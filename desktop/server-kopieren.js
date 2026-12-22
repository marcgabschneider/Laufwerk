// electron-builder filters node_modules out of extraResources, so the server folder is copied here (before signing)
const fs = require('fs'), path = require('path');
exports.default = async c => {
  const res = c.electronPlatformName === 'darwin' ? path.join(c.appOutDir, `${c.packager.appInfo.productFilename}.app`, 'Contents/Resources') : path.join(c.appOutDir, 'resources');
  fs.cpSync(path.join(__dirname, 'server'), path.join(res, 'server'), { recursive: true });
};
