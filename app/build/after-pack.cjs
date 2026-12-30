const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { Arch } = require('builder-util');

/** Dừng ngay nếu gói thiếu thư viện gốc của koffi cho đúng máy đích (dựng chéo, hoặc nó bị nhét vào trong asar). */
module.exports = async ({ appOutDir, electronPlatformName, arch, packager }) => {
  const folder = join(packager.getResourcesDir(appOutDir), 'app.asar.unpacked/node_modules/@koromix', `koffi-${electronPlatformName}-${Arch[arch]}`);
  if (!existsSync(folder)) throw new Error(`Thiếu ${folder}: chạy npm ci --os=${electronPlatformName} --cpu=${Arch[arch]} rồi dựng lại.`);
};
