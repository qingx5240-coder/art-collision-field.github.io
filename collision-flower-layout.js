const maxClusters = 36;
const mergeDistanceSquared = 3.5 ** 2;

function flowerRandom(seed) {
  let state = Math.floor(seed * 0x100000000) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

export function layoutFlowerClusters(entries, platforms, bounds) {
  const clusters = [];
  for (const item of entries) {
    const [x, z] = item.origin;
    const cluster = clusters.find(candidate => {
      if (item.hasContact !== candidate.item.hasContact) return false;
      if (!item.hasContact) return item.pair === candidate.item.pair;
      return (x - candidate.origin[0]) ** 2 + (z - candidate.origin[1]) ** 2 < mergeDistanceSquared;
    });
    if (cluster) {
      cluster.count++;
      cluster.latestTime = Number(item.entry.time) || 0;
    } else {
      clusters.push({item, origin: item.origin, count: 1, latestTime: Number(item.entry.time) || 0});
    }
  }

  // A small number of recent clusters represents the accumulated encounters.
  const visible = clusters.sort((a, b) => b.latestTime - a.latestTime).slice(0, maxClusters);
  const centers = [];
  const flowers = [];
  function openGround(x, z, clearance) {
    return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ
      && platforms.every(platform => (x - platform.x) ** 2 + (z - platform.z) ** 2 >= (platform.radius + clearance) ** 2);
  }

  // Recorded contacts take priority over estimated historical positions.
  visible.sort((a, b) => Number(b.item.hasContact) - Number(a.item.hasContact));
  for (const cluster of visible) {
    const random = flowerRandom(cluster.item.seed);
    const [x, z] = cluster.origin;
    let center = null;
    for (let attempt = 0; attempt < 160; attempt++) {
      const angle = random() * Math.PI * 2;
      const radius = attempt === 0 ? 0 : (0.8 + Math.floor(attempt / 20) * 1.3) * Math.sqrt(random());
      const px = x + Math.cos(angle) * radius;
      const pz = z + Math.sin(angle) * radius;
      if (openGround(px, pz, 0.85) && centers.every(([cx, cz]) => (px - cx) ** 2 + (pz - cz) ** 2 > 3.2 ** 2)) {
        center = [px, pz];
        break;
      }
    }
    if (!center) continue;
    centers.push(center);
    const points = [center];
    const count = Math.min(4, cluster.count);
    for (let attempt = 0; points.length < count && attempt < 60; attempt++) {
      const angle = random() * Math.PI * 2;
      const radius = 0.3 + 0.55 * Math.sqrt(random());
      const px = center[0] + Math.cos(angle) * radius;
      const pz = center[1] + Math.sin(angle) * radius;
      if (openGround(px, pz, 0) && points.every(([fx, fz]) => (px - fx) ** 2 + (pz - fz) ** 2 > 0.3 ** 2)) {
        points.push([px, pz]);
      }
    }
    points.forEach((point, petalIndex) => flowers.push({
      ...cluster.item, point, petalIndex, latestTime: cluster.latestTime
    }));
  }
  return flowers.sort((a, b) => a.latestTime - b.latestTime);
}
