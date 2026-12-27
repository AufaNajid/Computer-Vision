export type Box = { x: number; y: number; width: number; height: number };
export type TrackedPerson = Box & { id: number };
type Sample = { x: number; y: number; time: number };
type Track = { box: TrackedPerson; samples: Sample[] };
type FollowingEpisode = { since: number; reported: boolean };

const maxTrackGap = 700;
const followingWindow = 4_000;
const alertSpacing = 20_000;

function position(box: Box, time: number): Sample {
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.85, time };
}

function overlap(a: Box, b: Box): number {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return width * height / (a.width * a.height + b.width * b.height - width * height);
}

function movement(samples: Sample[], now: number) {
  const start = samples.find(sample => now - sample.time >= 850);
  const end = samples.at(-1);
  if (!start || !end) return null;
  const x = end.x - start.x;
  const y = end.y - start.y;
  const length = Math.hypot(x, y);
  return length >= 0.017 ? { x: x / length, y: y / length, length, end } : null;
}

export class MobileTracking {
  private tracks: Track[] = [];
  private episodes = new Map<string, FollowingEpisode>();
  private nextId = 1;
  private lastFrame = -Infinity;
  private lastAlert = -Infinity;

  update(boxes: Box[], time: number, stable = true) {
    if (time - this.lastFrame > maxTrackGap) this.episodes.clear();
    this.lastFrame = time;
    const candidates = this.tracks.filter(track => time - track.samples.at(-1)!.time <= maxTrackGap);
    const matches = candidates.flatMap(track => boxes.flatMap((box, index) => {
      const intersection = overlap(box, track.box);
      const point = position(box, time);
      const previous = track.samples.at(-1)!;
      const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
      const reach = Math.min(0.10, 0.025 + track.box.width / 2);
      return intersection >= 0.15 || distance < reach
        ? [{ index, track, score: intersection + 0.2 * (1 - Math.min(distance / reach, 1)) }]
        : [];
    })).sort((a, b) => b.score - a.score);
    const assigned = new Map<number, Track>();
    const used = new Set<number>();
    for (const { index, track } of matches) {
      if (assigned.has(index) || used.has(track.box.id)) continue;
      assigned.set(index, track);
      used.add(track.box.id);
    }
    const visible = boxes.map((box, index) => {
      const previous = assigned.get(index);
      const samples = previous?.samples.filter(sample => time - sample.time <= 1_650) ?? [];
      samples.push(position(box, time));
      return { box: { ...box, id: previous?.box.id ?? this.nextId++ }, samples };
    });
    this.tracks = [...visible, ...candidates.filter(track => !used.has(track.box.id))];

    const episodes = new Map<string, FollowingEpisode>();
    let alert = false;
    if (stable) {
      const moving = visible.flatMap(track => {
        const motion = movement(track.samples, time);
        return motion ? [{ id: track.box.id, ...motion }] : [];
      });
      for (const leader of moving) {
        for (const follower of moving) {
          const dx = leader.end.x - follower.end.x;
          const dy = leader.end.y - follower.end.y;
          const ahead = dx * leader.x + dy * leader.y;
          const lateral = Math.abs(dx * leader.y - dy * leader.x);
          const direction = leader.x * follower.x + leader.y * follower.y;
          const speedRatio = follower.length / leader.length;
          if (ahead < 0.065 || ahead > 0.38 || lateral > Math.min(0.06, ahead * 0.40) ||
              direction < 0.87 || speedRatio < 0.50 || speedRatio > 1.75) continue;
          const key = `${leader.id}:${follower.id}`;
          const episode = this.episodes.get(key) ?? { since: time, reported: false };
          if (!episode.reported && time - episode.since >= followingWindow && time - this.lastAlert >= alertSpacing) {
            episode.reported = true;
            this.lastAlert = time;
            alert = true;
          }
          episodes.set(key, episode);
        }
      }
    }
    this.episodes = episodes;
    return { people: visible.map(track => track.box), alert };
  }
}
