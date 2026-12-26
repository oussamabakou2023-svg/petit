/// <reference types="vite/client" />

declare module '*.glb?url&inline' {
  const src: string;
  export default src;
}
