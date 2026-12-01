import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseCsvText } from "../parser";
import { runValidationEngine } from "../validation-engine";
import type { Filial, Produto } from "@/types/promo";

function loadProdutos(): Produto[] {
  const txt = fs.readFileSync(
    path.join(process.cwd(), "Dados", "cadastro_produtos.csv"),
    "utf-8"
  );
  const lines = txt.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  return lines.slice(1).map((line) => {
    const [cod_produto, descricao, categoria, preco_atual, custo] = line.split(";");
    return {
      cod_produto: cod_produto.trim(),
      descricao: descricao.trim(),
      categoria: categoria.trim(),
      preco_atual: Number(preco_atual),
      custo: Number(custo),
    };
  });
}

function loadFiliais(): Filial[] {
  const txt = fs.readFileSync(
    path.join(process.cwd(), "Dados", "filiais.csv"),
    "utf-8"
  );
  const lines = txt.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  return lines.slice(1).map((line) => {
    const [cod_filial, nome, cidade, uf, situacao] = line.split(";");
    return {
      cod_filial: cod_filial.trim().toUpperCase(),
      nome: nome.trim(),
      cidade: cidade.trim(),
      uf: uf.trim(),
      situacao: situacao.trim().toLowerCase() as "ativa" | "inativa",
    };
  });
}

const produtos = loadProdutos();
const filiais = loadFiliais();
const csvText = fs.readFileSync(
  path.join(process.cwd(), "Dados", "promocoes_semana.csv"),
  "utf-8"
);

const rawRows = parseCsvText(csvText);
assert.equal(rawRows.length, 150, "Expected 150 rows in promocoes_semana.csv");

const result = runValidationEngine(rawRows, produtos, filiais, "2026-11-30");
const revisao = result.excecoes.filter((e) => e.status === "REVISAO_HUMANA");
const rejeitadas = result.excecoes.filter((e) => e.status === "REJEITADA");

console.log("Cadastradas:", result.cadastradas.length);
console.log("Revisao Humana:", revisao.length);
console.log("Rejeitadas:", rejeitadas.length);
console.log("Total:", result.cadastradas.length + revisao.length + rejeitadas.length);

assert.equal(result.cadastradas.length, 76, "Expected exactly 76 cadastradas");
assert.equal(revisao.length, 28, "Expected exactly 28 revisao humana");
assert.equal(rejeitadas.length, 46, "Expected exactly 46 rejeitadas");
assert.equal(
  result.cadastradas.length + revisao.length + rejeitadas.length,
  150,
  "Total must reconcile to 150"
);

// Verify key spot checks
const p103 = revisao.find((r) => r.id_linha === "P-103");
assert.ok(p103, "P-103 should be in REVISAO_HUMANA");
assert.equal(p103.cod_produto_sugerido, "1058", "P-103 should suggest 1058");

const p073 = revisao.find((r) => r.id_linha === "P-073");
assert.ok(p073, "P-073 (below cost) should be in REVISAO_HUMANA");

const p084 = revisao.find((r) => r.id_linha === "P-084");
assert.ok(p084, "P-084 (32 days + overlap) should be in REVISAO_HUMANA");
assert.ok(
  p084.todos_motivos.some((m) => m.codigo === "H03") &&
    p084.todos_motivos.some((m) => m.codigo === "H01"),
  "P-084 must carry both H03 (>30d) and H01 (overlap)"
);

// Verify idempotency when uploading the exact same batch a second time
const existingKeys = result.cadastradas.map((c) => ({
  cod_produto: c.cod_produto,
  cod_filial: c.cod_filial,
  preco_promocional: c.preco_promocional,
  data_inicio: c.data_inicio,
  data_fim: c.data_fim,
  id_linha: c.id_linha,
}));
const secondPass = runValidationEngine(
  rawRows,
  produtos,
  filiais,
  "2026-11-30",
  existingKeys
);
assert.equal(
  secondPass.cadastradas.length,
  0,
  "Re-uploading identical batch must register 0 duplicates"
);

console.log("ALL ENGINE TESTS PASSED 100%!");
