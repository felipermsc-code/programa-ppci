"""Extrai as tabelas do PDF da IN 1 - Parte 2 para JSON bruto (uma lista por página)."""
import json, sys, pdfplumber
pdf_path, out = sys.argv[1], sys.argv[2]
res = []
with pdfplumber.open(pdf_path) as pdf:
    for i, p in enumerate(pdf.pages, start=1):
        tabs = [t for t in p.extract_tables() if len(t) > 2]
        if tabs:
            res.append({"pagina": i, "tabelas": tabs, "texto": p.extract_text()})
json.dump(res, open(out, "w"), ensure_ascii=False, indent=1)
print(len(res), "páginas com tabelas")
