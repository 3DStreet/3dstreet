import { create } from 'zustand';

/** The image being matched to the map, by entity id (PlanAlignPanel). */
const usePlanAlignStore = create((set) => ({
  entityId: null,
  start: (entityId) => set({ entityId }),
  stop: () => set({ entityId: null })
}));

export default usePlanAlignStore;
