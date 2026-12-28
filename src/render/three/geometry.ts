import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Path, Shape, SphereGeometry } from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Building blocks for the models. All of them take canvas coordinates (y
// down) relative to the origin of the model and give them a depth around
// z = 0. Seen from the front, each looks exactly like its 2D counterpart.

export type Point = [number, number];

// Segments of a full circle. With 128, a circle with a radius of 34 pixels is
// nowhere more than 0.01 pixel off.
const SEGMENTS = 128;

// The palette colors as they are, without color management.
const rgb = (color: string): [number, number, number] => {
  const hex = parseInt(color.slice(1), 16);
  return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
};

export const setTint = (target: Color, color: string): Color => target.setRGB(...rgb(color));

// Gives a geometry its color. Only position, normal and color are kept, so all
// geometries can be merged.
const paint = (source: BufferGeometry, color: string): BufferGeometry => {
  const geometry = source.index ? source.toNonIndexed() : source;
  const { position, normal } = geometry.attributes;
  const base = rgb(color);
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) colors.set(base, i * 3);
  const result = new BufferGeometry();
  result.setAttribute('position', position);
  result.setAttribute('normal', normal);
  result.setAttribute('color', new BufferAttribute(colors, 3));
  return result;
};

// Models a flat shape by changing only its depth, so it still looks the same
// from the front. Faces are split first, or they couldn't bend.
export const sculpt = (source: BufferGeometry, maxEdge: number, depthAt: (x: number, y: number, z: number) => number): BufferGeometry => {
  const geometry = new TessellateModifier(maxEdge, 8).modify(source);
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    position.setZ(i, depthAt(position.getX(i), -position.getY(i), position.getZ(i)));
  }
  geometry.computeVertexNormals();
  return geometry;
};

export const merge = (...geometries: BufferGeometry[]): BufferGeometry => mergeGeometries(geometries);

// fillRect() with a depth.
export const box = (color: string, x: number, y: number, width: number, height: number, depth: number, z = 0): BufferGeometry => {
  const geometry = new BoxGeometry(width, height, depth);
  geometry.translate(x + width / 2, -(y + height / 2), z);
  return paint(geometry, color);
};

// A filled path with a depth, optionally with a hole.
export const prism = (color: string, points: Point[], depth: number, z = 0, hole?: Point[]): BufferGeometry => {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, -y) : shape.lineTo(x, -y)));
  if (hole) {
    const path = new Path();
    hole.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, -y) : path.lineTo(x, -y)));
    shape.holes.push(path);
  }
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, z - depth / 2);
  return paint(geometry, color);
};

// Offsets a path sideways, with miter joins (the default of a canvas stroke)
// and butt ends.
const offsetPath = (points: Point[], offset: number, closed: boolean): Point[] => {
  const n = points.length;
  const normal = (a: Point, b: Point): Point => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  };
  return points.map((point, i) => {
    const before = i > 0 || closed ? normal(points[(i - 1 + n) % n], point) : null;
    const after = i < n - 1 || closed ? normal(point, points[(i + 1) % n]) : null;
    const [ax, ay] = (before ?? after) as Point;
    const [bx, by] = (after ?? before) as Point;
    // The miter: along the sum of both normals, until both edges are reached.
    const scale = offset / (1 + ax * bx + ay * by);
    return [point[0] + (ax + bx) * scale, point[1] + (ay + by) * scale];
  });
};

// stroke() with a depth. Joins must be blunt enough for the canvas miter limit
// of 10 (all of them are).
export const stroke = (color: string, width: number, points: Point[], depth: number, z = 0, closed = false): BufferGeometry => {
  const left = offsetPath(points, width / 2, closed);
  const right = offsetPath(points, -width / 2, closed);
  if (!closed) {
    return prism(color, [...left, ...right.reverse()], depth, z);
  }
  const area = (p: Point[]): number => Math.abs(p.reduce((sum, [x, y], i) => sum + x * p[(i + 1) % p.length][1] - y * p[(i + 1) % p.length][0], 0));
  const [outer, inner] = area(left) > area(right) ? [left, right] : [right, left];
  return prism(color, outer, depth, z, inner);
};

// arc() as a sphere. The poles are on the z-axis, so the outline is a clean circle.
export const sphere = (color: string, radius: number): BufferGeometry => {
  const geometry = new SphereGeometry(radius, SEGMENTS, 32);
  geometry.rotateX(Math.PI / 2);
  return paint(geometry, color);
};

// The upper half of an arc() as a dome with a flat bottom at y = 0.
export const dome = (color: string, x: number, y: number, radius: number): BufferGeometry => {
  // A half sphere: a quarter turn from the front pole to the back pole.
  const shell = new SphereGeometry(radius, SEGMENTS / 2, 32, 0, Math.PI);
  shell.rotateX(Math.PI / 2);
  shell.computeBoundingBox();
  // Depending on the winding, the half ends up at either side. We need y > 0.
  if ((shell.boundingBox?.max.y ?? 0) < radius / 2) shell.rotateZ(Math.PI);
  const bottom = new CylinderGeometry(radius, radius, 0.01, SEGMENTS, 1);
  bottom.translate(0, 0.005, 0);
  const geometry = merge(paint(shell, color), paint(bottom, color));
  geometry.translate(x, -y, 0);
  return geometry;
};

// arc() as a cylinder pointing at the front camera.
export const disc = (color: string, radius: number, depth: number, z = 0): BufferGeometry => {
  const geometry = new CylinderGeometry(radius, radius, depth, SEGMENTS, 1);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, z);
  return paint(geometry, color);
};

// A flat, horizontal shape: x and z are given, y is the edge you see from the
// front. For wings and rotor blades.
export const plate = (color: string, points: Point[], y: number, thickness: number): BufferGeometry => {
  const geometry = prism(color, points, thickness);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, -y, 0);
  return geometry;
};

// fillRect() as an upright cylinder.
export const tube = (color: string, x: number, y: number, width: number, height: number): BufferGeometry => {
  // Vertices exactly at the left and right side keep the outline a rectangle.
  const geometry = new CylinderGeometry(width / 2, width / 2, height, 32, 1);
  geometry.translate(x + width / 2, -(y + height / 2), 0);
  return paint(geometry, color);
};
