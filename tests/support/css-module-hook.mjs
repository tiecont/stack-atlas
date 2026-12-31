import { createRequire, registerHooks } from 'node:module';

const cssProxySource = `
const proxy = new Proxy({}, {
  get(_target, prop) {
    if (prop === '__esModule') return false;
    if (prop === 'default') return proxy;
    if (typeof prop === 'symbol') return undefined;
    return String(prop);
  },
});
export default proxy;
`;

const cssCjsProxy = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop === '__esModule') return false;
      if (prop === 'default') return cssCjsProxy;
      if (typeof prop === 'symbol') return undefined;
      return String(prop);
    },
  },
);

let registered = false;

export function registerCssModuleStub() {
  if (registered) return;
  registered = true;
  registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith('.css')) {
        return { format: 'module', shortCircuit: true, source: cssProxySource };
      }
      return nextLoad(url, context);
    },
  });
  const require = createRequire(import.meta.url);
  require.extensions['.css'] = (mod) => {
    mod.exports = cssCjsProxy;
  };
}

registerCssModuleStub();
