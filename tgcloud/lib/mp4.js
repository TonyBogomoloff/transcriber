// Remux a flat Telegram MP4 to M4A without decoding. Keep the first audio
// track's timing and codec configuration, and rebase its interleaved chunks.
function check(ok) {
  if (!ok) throw new Error('Invalid or unsupported MP4');
}

export function audioTrack(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u32 = offset => view.getUint32(offset);
  function* boxes(start, end) {
    for (let i = start; i < end;) {
      let size = u32(i) || end - i;
      const header = size === 1 ? 16 : 8;
      if (header === 16) {
        check(u32(i + 8) === 0);
        size = u32(i + 12);
      }
      check(size >= header && i + size <= end);
      const type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
      yield { type, start: i, data: i + header, end: i + size };
      i += size;
    }
  }
  function child(parent, ...types) {
    for (const box of boxes(parent.data, parent.end)) {
      if (types.includes(box.type)) return box;
    }
    throw new Error('Missing MP4 box');
  }

  const root = { data: 0, end: bytes.length };
  const moov = child(root, 'moov');
  const mvhd = child(moov, 'mvhd');
  const mdat = child(root, 'mdat');
  let track, table;
  for (const box of boxes(moov.data, moov.end)) {
    if (box.type !== 'trak') continue;
    const mdia = child(box, 'mdia');
    if (u32(child(mdia, 'hdlr').data + 8) === 0x736f756e) { // soun
      track = box;
      table = child(child(mdia, 'minf'), 'stbl');
      break;
    }
  }
  check(track);
  const sizes = child(table, 'stsz');
  const mapping = child(table, 'stsc');
  const offsets = child(table, 'stco', 'co64');
  const width = offsets.type === 'co64' ? 8 : 4;
  const fixedSize = u32(sizes.data + 4);
  const samples = u32(sizes.data + 8);
  const runs = u32(mapping.data + 4);
  const chunks = u32(offsets.data + 4);
  check(samples && samples <= 1_000_000 && chunks && chunks <= samples && runs && runs <= chunks);
  check(sizes.data + 12 + (fixedSize ? 0 : samples * 4) <= sizes.end);
  check(mapping.data + 8 + runs * 12 === mapping.end && offsets.data + 8 + chunks * width === offsets.end);

  // Avoid allocating a second copy of a potentially large video.
  let audioSize = samples * fixedSize;
  if (!fixedSize) {
    for (let i = 0; i < samples; i++) audioSize += u32(sizes.data + 12 + i * 4);
  }
  check(audioSize > 0 && audioSize <= mdat.end - mdat.data);
  const moovSize = 8 + mvhd.end - mvhd.start + track.end - track.start;
  const out = new Uint8Array(24 + moovSize + 8 + audioSize);
  const target = new DataView(out.buffer);
  let pos = 0;
  function copy(start, end) {
    check(pos + end - start <= out.length);
    out.set(bytes.subarray(start, end), pos);
    pos += end - start;
  }
  function word(value) {
    target.setUint32(pos, value);
    pos += 4;
  }
  word(24); word(0x66747970); word(0x4d344120); word(0); word(0x4d344120); word(0x69736f6d); // ftyp M4A / isom
  word(moovSize);
  word(0x6d6f6f76); // moov
  copy(mvhd.start, mvhd.end);
  const newOffsets = pos + offsets.data + 8 - track.start;
  copy(track.start, track.end);
  const dataStart = pos;
  word(0); word(0x6d646174); // mdat

  let sample = 0;
  let previousEnd = mdat.data;
  let run = mapping.data + 8;
  check(u32(run) === 1);
  for (let i = 0; i < chunks; i++) {
    if (run + 12 < mapping.end && u32(run + 12) === i + 1) run += 12;
    const count = u32(run + 4);
    check(count && sample + count <= samples);
    let length = count * fixedSize;
    if (!fixedSize) {
      for (let j = 0; j < count; j++) length += u32(sizes.data + 12 + (sample + j) * 4);
    }
    sample += count;
    const entry = i * width;
    if (width === 8) check(u32(offsets.data + 8 + entry) === 0);
    const offset = u32(offsets.data + 8 + entry + width - 4);
    check(offset >= previousEnd && offset + length <= mdat.end);
    target.setUint32(newOffsets + entry + width - 4, pos);
    copy(offset, offset + length);
    previousEnd = offset + length;
  }
  check(sample === samples && run === mapping.data + 8 + (runs - 1) * 12);
  target.setUint32(dataStart, pos - dataStart);
  return out;
}
