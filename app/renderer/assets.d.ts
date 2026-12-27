declare module "*.png" {
  const src: string;
  export default src;
}

// Side-effect stylesheet imports (main.tsx), bundled by Vite
declare module "*.css";

// A worker Vite bundles into the page, so it runs from a blob: URL
declare module "*?worker&inline" {
  const InlineWorker: new () => Worker;
  export default InlineWorker;
}
