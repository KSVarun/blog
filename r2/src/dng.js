// Some cameras put the full-size JPEG preview in the first TIFF directory
// and the RAW pixels in a subdirectory. Only read that bounded JPEG strip.
export const isDng = (file) =>
  file.type === "image/x-adobe-dng" || /\.dng$/i.test(file.name);

export async function dngPreview(size, read) {
  async function slice(offset, length) {
    if (offset < 0 || length <= 0 || offset + length > size)
      throw Error("Invalid DNG offset.");
    const bytes = await read(offset, length);
    if (bytes.byteLength !== length) throw Error("Incomplete DNG preview.");
    return new DataView(bytes);
  }
  const header = await slice(0, 8);
  const order = header.getUint16(0);
  const le = order === 0x4949;
  if ((!le && order !== 0x4d4d) || header.getUint16(2, le) !== 42)
    throw Error("Invalid DNG header.");
  const offset = header.getUint32(4, le);
  const dir = await slice(offset, Math.min(size - offset, 16384));
  const count = dir.getUint16(0, le);
  if (2 + 12 * count > dir.byteLength) throw Error("Invalid DNG directory.");
  const tags = new Map();
  for (let i = 0; i < count; i++) {
    const entry = 2 + i * 12;
    if (dir.getUint32(entry + 4, le) !== 1) continue;
    const tag = dir.getUint16(entry, le);
    const type = dir.getUint16(entry + 2, le);
    if (type === 3) tags.set(tag, dir.getUint16(entry + 8, le));
    if (type === 4) tags.set(tag, dir.getUint32(entry + 8, le));
  }
  const jpegOffset = tags.get(513) ?? (tags.get(259) === 7 ? tags.get(273) : 0);
  const length = tags.get(514) ?? tags.get(279);
  if (!jpegOffset || !length || length > 32 * 1024 * 1024)
    throw Error("No supported DNG preview.");
  const jpeg = await slice(jpegOffset, length);
  if (jpeg.getUint16(0) !== 0xffd8) throw Error("Invalid DNG preview.");
  return {
    blob: new Blob([jpeg], { type: "image/jpeg" }),
    orientation: tags.get(274) || 1,
  };
}
