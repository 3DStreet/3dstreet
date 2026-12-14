/**
 * setSceneTeam (src/store.js): null means a personal scene. Personal Save
 * As and first saves call it with null after the scene is created.
 */
import { describe, it, expect } from 'vitest';
import useStore from '@/store';

describe('setSceneTeam', () => {
  it('sets a team scene', () => {
    useStore.getState().setSceneTeam({ orgId: 'org1', projectId: 'p1' });
    const { sceneOrgId, sceneProjectId } = useStore.getState();
    expect([sceneOrgId, sceneProjectId]).toEqual(['org1', 'p1']);
  });

  it('accepts null for a personal scene', () => {
    useStore.getState().setSceneTeam({ orgId: 'org1', projectId: 'p1' });
    expect(() => useStore.getState().setSceneTeam(null)).not.toThrow();
    const { sceneOrgId, sceneProjectId } = useStore.getState();
    expect([sceneOrgId, sceneProjectId]).toEqual([null, null]);
  });
});
