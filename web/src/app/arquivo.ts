/** Faz o navegador baixar um arquivo gerado no próprio programa. */
export function baixarArquivo(nome: string, conteudo: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(conteudo)
  a.download = nome.replace(/[\\/:*?"<>|]/g, '-')
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
