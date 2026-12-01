import fs from "node:fs";
import path from "node:path";
import type { Filial, Produto } from "@/types/promo";

let cachedProdutos: Produto[] | null = null;
let cachedFiliais: Filial[] | null = null;

export function getSeedProdutos(): Produto[] {
  if (cachedProdutos) return cachedProdutos;
  const filePath = path.join(process.cwd(), "Dados", "cadastro_produtos.csv");
  const txt = fs.readFileSync(filePath, "utf-8").replace(/^\uFEFF/, "");
  const lines = txt.split(/\r?\n/).filter((l) => l.trim().length > 0);
  cachedProdutos = lines.slice(1).map((line) => {
    const [cod_produto, descricao, categoria, preco_atual, custo] =
      line.split(";");
    return {
      cod_produto: cod_produto.trim(),
      descricao: descricao.trim(),
      categoria: categoria.trim(),
      preco_atual: Number(preco_atual.trim()),
      custo: Number(custo.trim()),
    };
  });
  return cachedProdutos;
}

export function getSeedFiliais(): Filial[] {
  if (cachedFiliais) return cachedFiliais;
  const filePath = path.join(process.cwd(), "Dados", "filiais.csv");
  const txt = fs.readFileSync(filePath, "utf-8").replace(/^\uFEFF/, "");
  const lines = txt.split(/\r?\n/).filter((l) => l.trim().length > 0);
  cachedFiliais = lines.slice(1).map((line) => {
    const [cod_filial, nome, cidade, uf, situacao] = line.split(";");
    return {
      cod_filial: cod_filial.trim().toUpperCase(),
      nome: nome.trim(),
      cidade: cidade.trim(),
      uf: uf.trim(),
      situacao: situacao.trim().toLowerCase() as "ativa" | "inativa",
    };
  });
  return cachedFiliais;
}

export function getSamplePromoCsv(): string {
  const filePath = path.join(process.cwd(), "Dados", "promocoes_semana.csv");
  return fs.readFileSync(filePath, "utf-8");
}
