import bzip2 from "bzip2";

// Pure JS decompressor, used outside the browser (e.g. the scripts/cache
// exporters). Browsers resolve Bzip2.web.ts, which uses a wasm build.
export class Bzip2 {
    static bzip2Header = new Uint8Array("BZh1".split("").map((char) => char.charCodeAt(0)));

    static async initWasm(): Promise<void> {}

    static decompress(compressed: Uint8Array, actualSize: number): Int8Array {
        const compressedBzip = new Uint8Array(compressed.length + 4);
        compressedBzip.set(Bzip2.bzip2Header, 0);
        compressedBzip.set(compressed, 4);
        return new Int8Array(bzip2.simple(bzip2.array(compressedBzip)).buffer);
    }
}
