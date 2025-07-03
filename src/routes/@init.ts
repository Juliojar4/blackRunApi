import express from 'express';
import fs from 'fs';
import path from 'path';

const router = express.Router();

// Carrega rotas legacy da pasta routes
const files = fs.readdirSync(__dirname);
files.forEach((file) => {
  if (file === '@init.ts' || file === '@init.js') return;
  if (!file.endsWith('.ts') && !file.endsWith('.js')) return;
  const routePath = path.join(__dirname, file);
  const routeModule = require(routePath);
  const route = routeModule.default || routeModule;
  if (typeof route === 'function') {
    router.use('/', route);
  }
});

// Carrega rotas dos módulos
const modulesDir = path.join(__dirname, '..', 'modules');
if (fs.existsSync(modulesDir)) {
  fs.readdirSync(modulesDir).forEach((mod) => {
    const tsFile = path.join(modulesDir, mod, 'routes.ts');
    const jsFile = path.join(modulesDir, mod, 'routes.js');
    let routeFile: string | null = null;
    if (fs.existsSync(tsFile)) routeFile = tsFile;
    else if (fs.existsSync(jsFile)) routeFile = jsFile;
    if (routeFile) {
      const routeModule = require(routeFile);
      const route = routeModule.default || routeModule;
      if (typeof route === 'function' || route instanceof express.Router) {
        router.use('/', route);
      }
    }
  });
}

export default router;
