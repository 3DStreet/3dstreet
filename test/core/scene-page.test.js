/* global describe, it */

/**
 * The page served at /scenes/UUID (#1970): what is injected, for which scenes,
 * and that every failure still opens the app.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  TITLE_ANCHOR,
  META_ANCHOR,
  sceneIdFromPath,
  renderScenePage,
  createIndexReader,
  createScenePageHandler
} = require('../../public/functions/scene-page.js');

const root = path.join(__dirname, '../..');
const INDEX = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ID = '0A1b2c3d-1111-4222-8333-444455556666';
const APP = 'https://3dstreet.app';
const IMAGE =
  'https://firebasestorage.googleapis.com/v0/b/x/o/preview.jpg?alt=media&token=t';
const SCENE = { title: 'Main Street', imagePath: IMAGE, visibility: 'public' };

const render = (scene, html = INDEX) =>
  renderScenePage({ html, sceneId: ID, scene, appBase: APP });

describe('scene page', () => {
  it('finds each anchor exactly once in index.html, inside <head>', () => {
    const head = INDEX.slice(0, INDEX.indexOf('</head>'));
    for (const anchor of [TITLE_ANCHOR, META_ANCHOR]) {
      assert.strictEqual(INDEX.split(anchor).length, 2, anchor);
      assert.ok(head.includes(anchor), anchor);
    }
  });

  it('routes data, then scene pages, before the catch-all', () => {
    const { rewrites } = JSON.parse(
      fs.readFileSync(path.join(root, 'public/firebase.json'), 'utf8')
    ).hosting;
    const order = ['/scenes/*.json', '/scenes/**', '**'].map((source) =>
      rewrites.findIndex((rewrite) => rewrite.source === source)
    );
    assert.ok(order[0] >= 0 && order[0] < order[1] && order[1] < order[2]);
    assert.strictEqual(rewrites[order[1]].function, 'scenePage');
  });

  it('reads the id from the path, keeping its case', () => {
    assert.strictEqual(sceneIdFromPath(`/scenes/${ID}`), ID);
    assert.strictEqual(sceneIdFromPath(`/scenes/${ID}/`), ID);
    assert.strictEqual(sceneIdFromPath(`/scenes/${ID}.json`), null);
    assert.strictEqual(sceneIdFromPath('/scenes/'), null);
  });

  describe('renderScenePage', () => {
    it('adds the title and tags, and changes nothing else', () => {
      const page = render(SCENE);
      assert.ok(page.includes('<title>Main Street · 3DStreet</title>'));
      assert.ok(page.includes('property="og:title" content="Main Street"'));
      assert.ok(
        page.includes(`property="og:url" content="${APP}/scenes/${ID}"`)
      );
      assert.ok(page.includes(`content="${IMAGE.replace('&', '&amp;')}"`));
      assert.ok(page.includes('content="summary_large_image"'));
      const [before, rest] = INDEX.split(TITLE_ANCHOR);
      const [between, after] = rest.split(META_ANCHOR);
      assert.ok(page.startsWith(before));
      assert.ok(page.includes(`3DStreet</title>${between}<meta`));
      assert.ok(page.endsWith(after));
    });

    it('treats a scene without the field as public', () => {
      assert.ok(render({ title: 'Old' }).includes('<title>Old · 3DStreet'));
    });

    it('serves the plain page for private and missing scenes', () => {
      for (const scene of [{}, { author: 'a' }, { orgId: 'o' }]) {
        assert.strictEqual(
          render({ ...SCENE, ...scene, visibility: 'private' }),
          INDEX
        );
      }
      assert.strictEqual(render(null), INDEX);
    });

    it('previews an unlisted scene, but keeps it out of search engines', () => {
      const page = render({ ...SCENE, visibility: 'unlisted' });
      assert.ok(page.includes('<title>Main Street · 3DStreet</title>'));
      assert.ok(page.includes('property="og:title" content="Main Street"'));
      assert.ok(page.includes('property="og:image"'));
      assert.ok(page.includes('"visibility":"unlisted"'));
      assert.ok(page.includes('name="robots" content="noindex"'));
      assert.ok(!render(SCENE).includes('noindex'));
    });

    it('serves the page untouched when an anchor is missing or repeated', () => {
      for (const anchor of [TITLE_ANCHOR, META_ANCHOR]) {
        for (const html of [INDEX.replace(anchor, ''), INDEX + anchor]) {
          assert.strictEqual(render(SCENE, html), html);
        }
      }
    });

    it('escapes the title and takes $ literally', () => {
      const page = render({
        ...SCENE,
        title: `</title><script>x()</script>"'$& $\` ${META_ANCHOR}`
      });
      assert.ok(!page.includes('<script>x()'));
      assert.ok(
        page.includes('&quot;&#39;$&amp; $` &lt;!-- scene-meta --&gt;')
      );
    });

    it('omits an image that is not a Firebase Storage URL', () => {
      for (const imagePath of [
        undefined,
        '/ui_assets/x.jpg',
        'https://evil.example/x.jpg',
        'javascript:alert(1)'
      ]) {
        const page = render({ ...SCENE, imagePath });
        assert.ok(!page.includes('og:image'));
        assert.ok(page.includes('name="twitter:card" content="summary"'));
      }
    });

    it('keeps the default page title for an untitled scene', () => {
      for (const title of [undefined, null, '  ', 42]) {
        const page = render({ ...SCENE, title });
        assert.ok(page.includes(TITLE_ANCHOR));
        assert.ok(page.includes('og:title" content="3DStreet scene"'));
      }
    });

    it('carries the public flags', () => {
      const flags = (scene) =>
        JSON.parse(/id="scene-meta">(.*?)<\/script>/.exec(render(scene))[1]);
      assert.deepStrictEqual(flags(SCENE), {
        sceneId: ID,
        visibility: 'public',
        allowRemix: true
      });
      assert.strictEqual(
        flags({ ...SCENE, allowRemix: false }).allowRemix,
        false
      );
    });
  });

  describe('createIndexReader', () => {
    it('caches, refreshes, and keeps the last copy when a refresh fails', async () => {
      let time = 1000;
      let calls = 0;
      let ok = true;
      const read = createIndexReader({
        url: APP,
        now: () => time,
        fetchPage: async () => ({
          ok,
          status: 500,
          text: async () => `v${++calls}`
        })
      });
      assert.strictEqual(await read(), 'v1');
      assert.strictEqual(await read(), 'v1');
      time += 61 * 1000;
      assert.strictEqual(await read(), 'v2');
      time += 61 * 1000;
      ok = false;
      assert.strictEqual(await read(), 'v2');
    });

    it('throws when there is no copy to fall back to', async () => {
      const read = createIndexReader({
        url: APP,
        fetchPage: async () => ({ ok: false, status: 503 })
      });
      await assert.rejects(read(), /503/);
    });
  });

  describe('handler', () => {
    const request = async (options, url = `/scenes/${ID}`) => {
      const result = { headers: {} };
      const res = {
        set: (name, value) => {
          result.headers[name] = value;
          return res;
        },
        status: (status) => Object.assign(result, { status }) && res,
        type: () => res,
        send: (body) => Object.assign(result, { body }) && res,
        redirect: (status, location) =>
          Object.assign(result, { status, location })
      };
      await createScenePageHandler({
        readIndex: async () => INDEX,
        readScene: async () => SCENE,
        appBase: APP,
        ...options
      })({ path: url.split('?')[0], url }, res);
      return result;
    };

    it('serves the scene page with CDN caching', async () => {
      const { status, body, headers } = await request();
      assert.strictEqual(status, 200);
      assert.strictEqual(body, render(SCENE));
      assert.match(headers['Cache-Control'], /max-age=0.*s-maxage=300/);
    });

    it('serves the plain page, uncached, when the scene read fails or hangs', async () => {
      for (const readScene of [
        async () => {
          throw new Error('down');
        },
        () => new Promise(() => {})
      ]) {
        const { status, body, headers } = await request({
          readScene,
          sceneTimeoutMs: 10
        });
        assert.strictEqual(status, 200);
        assert.strictEqual(body, INDEX);
        assert.strictEqual(headers['Cache-Control'], 'no-store');
      }
    });

    it('serves the plain page without a lookup when the path has no scene id', async () => {
      const readScene = () => assert.fail('looked up');
      const { status, body } = await request({ readScene }, '/scenes/nope');
      assert.strictEqual(status, 200);
      assert.strictEqual(body, INDEX);
    });

    it('redirects to the hash link when index.html cannot be read', async () => {
      const readIndex = async () => {
        throw new Error('down');
      };
      const result = await request({ readIndex }, `/scenes/${ID}?embed=true`);
      assert.strictEqual(result.status, 302);
      assert.strictEqual(result.location, `/?embed=true#/scenes/${ID}`);
      assert.strictEqual(result.headers['Cache-Control'], 'no-store');
    });
  });
});
