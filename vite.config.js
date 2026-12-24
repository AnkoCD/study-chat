export default {
  worker: {format:'es',rollupOptions:{output:{inlineDynamicImports:true}}},
  build: {
    emptyOutDir: false,
    assetsInlineLimit: 0,
    rollupOptions: {output: {manualChunks: {math: ['katex'], ui: ['react','react-dom'], markdown: ['react-markdown','remark-gfm','remark-math','rehype-katex']}}}
  }
}
