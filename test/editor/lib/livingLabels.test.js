import { describe, it, expect } from 'vitest';
import { Group, PerspectiveCamera, Scene } from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { CityLabels } from '@/living/labels.js';
import { cityPlaces } from '@/living/places.js';

describe('Living place labels', () => {
  const data = {
    places: [
      { n: 'District', x: 0, y: 20, k: 'suburb' },
      { n: 'Outside', x: -4001, y: 0, k: 'city' }
    ],
    poi: [
      { n: 'Park', x: 15, y: 10, w: 1, a: 70000, k: 'leisure=park' },
      { n: 'Park', x: 40, y: 30, w: 1, a: 150, k: 'leisure=park' }
    ],
    streets: [
      ['Street', -10, 20],
      ['Far', 0, -4100]
    ]
  };
  it('clips the regional gazetteer, deduplicates and orders by priority', () => {
    const places = cityPlaces(data, [{ n: 'District', x: 0, y: 20, a: 10000 }]);
    expect(places.map((p) => p.name)).toEqual(['District', 'Park', 'Street']);
    expect(places[1]).toMatchObject({ east: 15, north: 10, hi: 4 });
  });
  it('filters the same gazetteer around a view outside downtown', () => {
    const places = cityPlaces(data, [], { east: 0, north: -8000 });
    expect(places.map((p) => p.name)).toEqual(['Far']);
    expect(places[0]).toMatchObject({ east: 0, north: -4100 });
  });
  it('reserves the city name for distant views and keeps the squares it lists', () => {
    const places = [
      { n: 'Boston', x: 5, y: 5, k: 'city' },
      { n: 'Copley Square', x: 0, y: 5, k: 'square' },
      { n: 'Minor Square', x: 5, y: 0, k: 'square' }
    ];
    const result = cityPlaces({ places, poi: [], streets: [] }, [], undefined, {
      name: 'Boston',
      squares: '^(Copley|Harvard)\\b'
    });
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ name: 'Boston', kind: 'city', lo: 13 });
    expect(result[1]).toMatchObject({
      name: 'Copley Square',
      kind: 'district'
    });
  });
  it('avoids collisions, follows the map transform and detaches DOM on removal', () => {
    const renderer = new CSS2DRenderer();
    renderer.setSize(1440, 900);
    const scene = new Scene();
    const camera = new PerspectiveCamera(20, 1.6, 0.01, 20000);
    camera.position.set(0, 0, 1000);
    camera.updateMatrixWorld(true);
    const group = new Group();
    scene.add(group);
    const labels = new CityLabels();
    labels.set(cityPlaces(data, []), (east) => (east < 0 ? 16 : 2));
    const draw = () => {
      scene.updateMatrixWorld(true);
      labels.update(
        group,
        camera,
        { clientWidth: 1440, clientHeight: 900 },
        1000,
        0.5
      );
      renderer.render(scene, camera);
      return renderer.domElement.children;
    };
    const children = draw();
    expect(children.length).toBe(1);
    expect(children[0].textContent).toBe('Park');
    expect(children[0].style.pointerEvents).toBe('none');
    expect(children[0].style.fontFamily).toContain('Living Instrument Sans');
    expect(group.children[0].position.toArray()).toEqual([10, 16, 15]);
    const transform = children[0].style.transform;
    group.position.x = 30;
    expect(draw()[0].style.transform).not.toBe(transform);
    group.visible = false;
    expect(draw()[0].style.display).toBe('none');
    labels.clear();
    expect(group.children).toHaveLength(0);
    expect(children).toHaveLength(0);
  });
});
