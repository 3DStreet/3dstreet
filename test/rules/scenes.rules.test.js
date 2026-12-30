/**
 * Firestore rules — scene visibility (#1267, docs/scene-visibility.md).
 *
 * Run via `npm run test:rules`.
 */

import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  deleteField
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const AUTHOR = 'author-uid';
const OTHER = 'other-uid';

let testEnv;

const authorDb = () => testEnv.authenticatedContext(AUTHOR).firestore();
const otherDb = () => testEnv.authenticatedContext(OTHER).firestore();
const anonDb = () => testEnv.unauthenticatedContext().firestore();
const sceneRef = (db, id) => doc(db, 'scenes', id);

const scene = (extra = {}) => ({
  author: AUTHOR,
  title: 'A scene',
  data: [],
  updateTimestamp: new Date('2026-11-01'),
  ...extra
});

async function seed(id, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(sceneRef(ctx.firestore(), id), data);
  });
}

describe('firestore.rules — scenes visibility', () => {
  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-3dstreet-rules-scenes',
      firestore: {
        rules: readFileSync(
          resolve(__dirname, '../../public/firestore.rules'),
          'utf8'
        ),
        host: '127.0.0.1',
        port: 8080
      }
    });
  });

  afterAll(async () => {
    await testEnv?.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seed('legacy', scene()); // no visibility field: public
    // Backfilled personal scenes carry orgId: null (My scenes queries it).
    await seed('public', scene({ visibility: 'public', orgId: null }));
    await seed('unlisted', scene({ visibility: 'unlisted', orgId: null }));
    await seed('private', scene({ visibility: 'private', orgId: null }));
  });

  describe('get', () => {
    it('anyone can open legacy, public and unlisted scenes', async () => {
      for (const id of ['legacy', 'public', 'unlisted']) {
        await assertSucceeds(getDoc(sceneRef(anonDb(), id)));
        await assertSucceeds(getDoc(sceneRef(otherDb(), id)));
      }
    });

    it('only the author can open a private scene', async () => {
      await assertSucceeds(getDoc(sceneRef(authorDb(), 'private')));
      await assertFails(getDoc(sceneRef(otherDb(), 'private')));
      await assertFails(getDoc(sceneRef(anonDb(), 'private')));
    });
  });

  describe('list', () => {
    it('the community feed query (visibility == public) is allowed and excludes the others', async () => {
      const snapshot = await assertSucceeds(
        getDocs(
          query(
            collection(anonDb(), 'scenes'),
            where('visibility', '==', 'public'),
            orderBy('updateTimestamp', 'desc')
          )
        )
      );
      const ids = snapshot.docs.map((d) => d.id);
      if (ids.join() !== 'public') throw new Error(`got ${ids}`);
    });

    it('an unfiltered query is refused', async () => {
      await assertFails(getDocs(collection(anonDb(), 'scenes')));
      await assertFails(getDocs(collection(otherDb(), 'scenes')));
    });

    const myScenes = (db, author) =>
      getDocs(
        query(
          collection(db, 'scenes'),
          where('author', '==', author),
          where('orgId', '==', null)
        )
      );

    it('the author lists their personal scenes, private included', async () => {
      const snapshot = await assertSucceeds(myScenes(authorDb(), AUTHOR));
      // The legacy doc has no orgId until the backfill sets it.
      if (snapshot.size !== 3) throw new Error(`got ${snapshot.size}`);
    });

    it('listing by author alone is refused (team scenes need membership)', async () => {
      await assertFails(
        getDocs(
          query(collection(authorDb(), 'scenes'), where('author', '==', AUTHOR))
        )
      );
    });

    it("listing someone else's scenes by author is refused", async () => {
      await assertFails(myScenes(otherDb(), AUTHOR));
    });
  });

  describe('create', () => {
    it('a signed-in user creates a public scene as its author', async () => {
      await assertSucceeds(
        setDoc(sceneRef(otherDb(), 'n2'), {
          author: OTHER,
          visibility: 'public',
          orgId: null
        })
      );
    });

    // What the Bollard Buddy iOS app (SceneExportService.swift) sends: its
    // installed versions leave out visibility and orgId.
    const iosScene = (extra = {}) => ({
      author: OTHER,
      createTimestamp: serverTimestamp(),
      updateTimestamp: serverTimestamp(),
      data: [
        {
          id: 'street-container',
          'data-layer-name': 'User Layers',
          components: {},
          children: [
            { id: 'default-street', components: {} },
            {
              id: 'bollard-buddy-1234ABCD',
              class: ['user-group'],
              'data-layer-name': 'Bollard Buddy: 1 bollard',
              components: { position: '0 0 0' },
              children: [
                {
                  id: 'object-1',
                  mixin: 'bollard',
                  'data-layer-name': 'Bollard',
                  components: { position: '1 0 2', rotation: '0 -90 0' }
                }
              ]
            }
          ]
        }
      ],
      imagePath: '',
      memory: { projectInfo: { description: '' } },
      title: 'Bollard Buddy Session',
      version: '0.5.6',
      latitude: 37.77,
      longitude: -122.42,
      ...extra
    });

    it('accepts the iOS app document, with and without visibility and orgId', async () => {
      await assertSucceeds(setDoc(sceneRef(otherDb(), 'n1'), iosScene()));
      await assertSucceeds(
        setDoc(
          sceneRef(otherDb(), 'n1b'),
          iosScene({ visibility: 'public', orgId: null })
        )
      );
    });

    it('the iOS app updates its scene, whatever its visibility, without changing it', async () => {
      await assertSucceeds(setDoc(sceneRef(otherDb(), 'n1'), iosScene()));
      await assertSucceeds(
        updateDoc(sceneRef(otherDb(), 'n1'), { imagePath: 'https://x/y.jpg' })
      );
      for (const visibility of ['public', 'unlisted', 'private']) {
        await seed('mine', iosScene({ visibility, orgId: null }));
        await assertSucceeds(
          setDoc(sceneRef(otherDb(), 'mine'), iosScene(), { merge: true })
        );
        const saved = (await getDoc(sceneRef(otherDb(), 'mine'))).data();
        if (saved.visibility !== visibility || saved.orgId !== null) {
          throw new Error(`got ${saved.visibility}, ${saved.orgId}`);
        }
      }
    });

    it('leaving out a field is no way around the visibility checks', async () => {
      for (const visibility of ['unlisted', 'private', null]) {
        await assertFails(
          setDoc(sceneRef(otherDb(), 'n1'), { author: OTHER, visibility })
        );
      }
      await assertFails(
        setDoc(sceneRef(otherDb(), 'n1'), { author: OTHER, orgId: 'some-org' })
      );
      await assertFails(setDoc(sceneRef(otherDb(), 'n1'), { author: AUTHOR }));
      await assertFails(setDoc(sceneRef(anonDb(), 'n1'), { author: AUTHOR }));
    });

    it('cannot create an unlisted scene directly (Pro, through the callable)', async () => {
      await assertFails(
        setDoc(sceneRef(otherDb(), 'n3'), {
          author: OTHER,
          visibility: 'unlisted',
          orgId: null
        })
      );
    });

    it('cannot create a private scene directly (Pro, through the callable)', async () => {
      await assertFails(
        setDoc(sceneRef(otherDb(), 'n4'), {
          author: OTHER,
          visibility: 'private',
          orgId: null
        })
      );
    });

    it('cannot create a scene in someone else’s name', async () => {
      await assertFails(
        setDoc(sceneRef(otherDb(), 'n5'), {
          author: AUTHOR,
          visibility: 'public',
          orgId: null
        })
      );
    });

    it('cannot create a scene signed out', async () => {
      await assertFails(
        setDoc(sceneRef(anonDb(), 'n6'), {
          author: AUTHOR,
          visibility: 'public',
          orgId: null
        })
      );
    });

    it('rejects an unknown visibility value', async () => {
      await assertFails(
        setDoc(sceneRef(otherDb(), 'n7'), {
          author: OTHER,
          visibility: 'secret',
          orgId: null
        })
      );
    });
    it('cannot create a scene with allowRemix disabled directly', async () => {
      await assertFails(
        setDoc(sceneRef(otherDb(), 'n8'), {
          author: OTHER,
          visibility: 'public',
          orgId: null,
          allowRemix: false
        })
      );
    });
  });

  describe('update', () => {
    it('the author saves a private scene without touching visibility', async () => {
      await assertSucceeds(
        updateDoc(sceneRef(authorDb(), 'private'), { title: 'Renamed' })
      );
    });

    it('the author cannot disable remixing directly, but can re-enable or save unchanged', async () => {
      await seed(
        'no-remix',
        scene({ visibility: 'public', orgId: null, allowRemix: false })
      );
      await assertFails(
        updateDoc(sceneRef(authorDb(), 'public'), { allowRemix: false })
      );
      await assertSucceeds(
        updateDoc(sceneRef(authorDb(), 'no-remix'), { title: 'Edited' })
      );
      await assertSucceeds(
        updateDoc(sceneRef(authorDb(), 'no-remix'), { allowRemix: true })
      );
    });

    it('the author lowers a private scene to unlisted or public', async () => {
      await assertSucceeds(
        updateDoc(sceneRef(authorDb(), 'private'), { visibility: 'unlisted' })
      );
      await assertSucceeds(
        updateDoc(sceneRef(authorDb(), 'unlisted'), { visibility: 'public' })
      );
    });

    it('the author cannot make a public scene unlisted directly', async () => {
      for (const id of ['public', 'legacy']) {
        await assertFails(
          updateDoc(sceneRef(authorDb(), id), { visibility: 'unlisted' })
        );
      }
    });

    it('the author saves an unlisted scene, also after Pro ended', async () => {
      await assertSucceeds(
        updateDoc(sceneRef(authorDb(), 'unlisted'), { title: 'Renamed' })
      );
      await assertFails(
        updateDoc(sceneRef(authorDb(), 'unlisted'), { visibility: 'private' })
      );
    });

    it('the author cannot make a scene private directly', async () => {
      await assertFails(
        updateDoc(sceneRef(authorDb(), 'public'), { visibility: 'private' })
      );
      await assertFails(
        updateDoc(sceneRef(authorDb(), 'legacy'), { visibility: 'private' })
      );
    });

    it('the author cannot give the scene away', async () => {
      await assertFails(
        updateDoc(sceneRef(authorDb(), 'public'), { author: OTHER })
      );
      await assertFails(
        updateDoc(sceneRef(authorDb(), 'public'), { author: deleteField() })
      );
    });

    it('nobody else can update a scene', async () => {
      await assertFails(
        updateDoc(sceneRef(otherDb(), 'public'), { title: 'Hijacked' })
      );
      await assertFails(
        updateDoc(sceneRef(anonDb(), 'public'), { title: 'Hijacked' })
      );
    });
  });

  describe('delete', () => {
    it('only the author deletes', async () => {
      await assertFails(deleteDoc(sceneRef(otherDb(), 'private')));
      await assertSucceeds(deleteDoc(sceneRef(authorDb(), 'private')));
    });
  });
});
