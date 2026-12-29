declare global {
  interface Window { nexora: { invoke: (m: string, ...a: unknown[]) => Promise<any>; on: (cb: (ch: string, p: any) => void) => () => void; pathForFile: (f: File) => string } }
}
export const call = <T = any>(method: string, ...args: unknown[]): Promise<T> => window.nexora.invoke(method, ...args);
export const onEvent = (cb: (ch: string, p: any) => void) => window.nexora.on(cb);
export const fileUrl = (p: string) => `nexora-file://local${encodeURI(p).replace(/#/g, '%23').replace(/\?/g, '%3F')}`;
