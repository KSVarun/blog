import { createSHA256, createMD5 } from "hash-wasm";
self.onmessage = async ({ data: { file, part } }) => {
  try {
    const sha = await createSHA256(),
      md5 = await createMD5(),
      checks = [];
    let last = 0;
    for (let pos = 0; pos < file.size; pos += 1048576) {
      const chunk = new Uint8Array(
        await file.slice(pos, pos + 1048576).arrayBuffer(),
      );
      sha.update(chunk);
      md5.update(chunk);
      const end = pos + chunk.length;
      if (end % part === 0 || end === file.size) {
        checks.push(btoa(String.fromCharCode(...md5.digest("binary"))));
        md5.init();
      }
      if (Date.now() - last > 180) {
        self.postMessage({ progress: end / file.size });
        last = Date.now();
      }
    }
    self.postMessage({ hash: sha.digest(), checks });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
