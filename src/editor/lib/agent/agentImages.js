/**
 * Pictures a tool returned, made small enough to send to the model. Tools
 * return up to 1280 px (captureView more, or PNG); the proxy drops an image
 * over 400k characters of base64, and every step sends the pictures again.
 */
const MAX_DIM = 1024;
const SMALL_ENOUGH_CHARS = 200000;
const MAX_CHARS = 390000;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('could not decode the picture'));
    image.src = src;
  });
}

async function shrink({ data, mimeType }) {
  const image = await loadImage(`data:${mimeType};base64,${data}`);
  const scale = Math.min(1, MAX_DIM / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.75, 0.5]) {
    const small = canvas.toDataURL('image/jpeg', quality).split(',')[1];
    if (small && small.length <= MAX_CHARS) {
      return { data: small, mimeType: 'image/jpeg' };
    }
  }
  throw new Error('the picture is too large');
}

/** The same MCP content blocks with every image fit to send. */
export async function shrinkImageBlocks(blocks) {
  return Promise.all(
    blocks.map(async (block) => {
      if (block.type !== 'image' || block.data.length <= SMALL_ENOUGH_CHARS) {
        return block;
      }
      try {
        return { ...block, ...(await shrink(block)) };
      } catch (error) {
        console.warn('agent: picture not sent to the model:', error);
        // Say so, or the model would describe a picture it never got.
        return {
          type: 'text',
          text: `[The picture could not be sent to you: ${error.message}. Do not describe it.]`
        };
      }
    })
  );
}
