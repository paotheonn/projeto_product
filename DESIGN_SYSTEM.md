# Design System — Validador de Promoções IA

Extraído integralmente das pranchas `Doc / Colors`, `Doc / Typography`, `Doc / Spacing & Radius`, `Doc / Effects` e `Doc / Icons` no Paper (`Projeto IA`).

## 1. Princípios Visuais
- **Superfícies:** separadas por bordas `1px` (`border/default`). Sombras ficam **restritas a elementos flutuantes** (popovers e botões).
- **Tipografia:** 1 família única (`Instrument Sans`, Google Fonts), usando `tabular-nums` para todos os números, preços e contadores.
- **Grid & Estrutura:**
  - Sidebar: `248px`
  - Top bar: `64px`
  - Padding de conteúdo: `32px`
  - Gutter entre cards: `24px`
  - Escala de espaçamento base `4px`: `1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 40, 48, 64` px
- **Raios de borda:** `xs: 2px`, `sm: 4px`, `md: 6px`, `lg: 8px`, `xl: 12px`, `full: 9999px`
- **Ícones:** Outline `20px` com stroke `1.75px` (`upload`, `download`, `check`, `circle-check`, `circle-x`, `alert`, `filter`, `calendar`, `chart`, `dashboard`, `tag`, `package`, `warehouse`, `search`, `info`, `x`, `refresh`, `eye`, `sun`, `moon`, etc.)

---

## 2. Tokens Semânticos de Cor (Light / Dark)

### Background
| Token | Light | Dark | Uso |
| :--- | :--- | :--- | :--- |
| `bg/canvas` | `#FFFFFF` | `#0C110F` | Fundo principal da página |
| `bg/surface` | `#FFFFFF` | `#141A17` | Cards, tabelas e painéis |
| `bg/subtle` | `#F6F8F7` | `#1A211E` | Cabeçalhos de tabela, sidebar, áreas secundárias |
| `bg/hover` | `#F0F3F1` | `#1F2723` | Hover de linhas e itens de menu |
| `bg/disabled` | `#EEF1EF` | `#1F2622` | Controles desabilitados |
| `bg/inverse` | `#0F1714` | `#F2F5F3` | Tooltips e contrastes invertidos |
| `bg/scrim` | `#0F1714 45%` | `#000000 60%` | Backdrop de modais |

### Border
| Token | Light | Dark | Uso |
| :--- | :--- | :--- | :--- |
| `border/default` | `#E6EAE8` | `#262E2A` | Separador padrão `1px` de cards e tabelas |
| `border/strong` | `#8A958F` | `#5C6862` | Inputs e bordas de destaque |
| `border/focus` | `#047857` | `#34D399` | Anel de foco acessível |

### Text
| Token | Light | Dark | Uso |
| :--- | :--- | :--- | :--- |
| `text/primary` | `#0F1714` | `#F2F5F3` | Títulos, valores e texto principal |
| `text/secondary` | `#4B5852` | `#A9B4AE` | Descrições e labels de apoio |
| `text/tertiary` | `#6B7771` | `#87938D` | Metadados e placeholders |
| `text/on-brand` | `#FFFFFF` | `#06281D` | Texto sobre `brand/primary` |
| `text/disabled` | `#9AA59F` | `#5C6862` | Texto desabilitado |

### Brand & Action Queue Panel (Destaque Hero/Fila de Ação)
| Token | Light | Dark | Uso |
| :--- | :--- | :--- | :--- |
| `brand/primary` | `#047857` | `#34D399` | Botão primário, aba ativa, ação principal |
| `brand/primary-hover` | `#065F46` | `#6EE7B7` | Hover de ação primária |
| `brand/tint` | `#ECFDF5` | `#10291F` | Fundo sutil de destaque da marca |
| `brand/on-tint` | `#047857` | `#6EE7B7` | Texto sobre `brand/tint` |
| `hero/bg` | `#064E3B` | `#0F3D2E` | Painel de destaque (Upload / Fila de Revisão / Resumo IA) |
| `hero/raised` | `#0A5F49` | `#17513F` | Sub-blocos elevados dentro do painel hero |
| `hero/border` | `#1F6A54` | `#24604D` | Divisórias internas do painel hero |
| `hero/text` | `#FFFFFF` | `#F2F5F3` | Texto principal no painel hero |
| `hero/text-muted` | `#A7F3D0` | `#A7F3D0` | Texto auxiliar no painel hero |

### Status (Mapeamento direto para os 3 Baldes!)
| Balde / Estado | Token | Light | Dark | Tint (Light / Dark) |
| :--- | :--- | :--- | :--- | :--- |
| **Cadastradas (ERP)** | `status/success` | `#047857` | `#34D399` | `#ECFDF5` / `#10291F` |
| **Revisão Humana** | `status/warning` | `#93590A` | `#F5B546` | `#FEF6E7` / `#2E2410` |
| **Rejeitadas** | `status/danger` | `#B42318` | `#F97066` | `#FEF0EE` / `#351714` |
| **Normalizada / Info IA** | `status/info` | `#1D5FBF` | `#7CB0F5` | `#EEF4FE` / `#14233A` |

### Charts
- `chart/series-1`: `#047857` / `#1FA97A`
- `chart/series-2`: `#B87A16` / `#BE8728`
- `chart/series-3`: `#4F5FBF` / `#7381DC`
- `chart/stem`: `#BFE5D6` / `#1F5A47`
- `chart/prior`: `#8A958F` / `#6F7B75`
- `chart/grid`: `#EEF1EF` / `#222A26`
- Heat scale (`heat-1` → `heat-5`): `#E3F5EE` → `#BFE5D6` → `#86CDB5` → `#0A7F5F` → `#065F46`

---

## 3. Escala Tipográfica (`Instrument Sans`)
| Estilo | Tamanho / Linha | Peso | Uso |
| :--- | :--- | :--- | :--- |
| `Display/32 SemiBold` | `32 / 40 px` | `600` | Título da página / KPI principal |
| `Display/28 SemiBold` | `28 / 36 px` | `600` | Métricas de cards |
| `Heading/24 SemiBold` | `24 / 32 px` | `600` | Títulos de seção |
| `Heading/20 SemiBold` | `20 / 28 px` | `600` | Subtítulos de blocos / gráficos |
| `Title/16 SemiBold` | `16 / 24 px` | `600` | Cabeçalho de painel / modal |
| `Title/14 SemiBold` | `14 / 20 px` | `600` | Cabeçalho de coluna / botão |
| `Body/14 Medium` | `14 / 20 px` | `500` | Item de tabela principal, nav |
| `Body/14 Regular` | `14 / 20 px` | `400` | Corpo padrão |
| `Body/13 Medium` | `13 / 18 px` | `500` | Filtros, badges, rótulos |
| `Body/13 Regular` | `13 / 18 px` | `400` | Subtextos e explicações |
| `Caption/12 Medium` | `12 / 16 px` | `500` | Cabeçalhos de tabela e chips |
| `Caption/12 Regular` | `12 / 16 px` | `400` | Legendas de gráfico e metadados |
| `Caption/11 Medium` | `11 / 14 px` | `500` | Micro-contadores em badges |

---

## 4. Efeitos (Sombras)
- `Elevation/Button`: `0px 1px 2px rgba(15, 23, 20, 0.08)` (`#0F171414`)
- `Elevation/Popover`: `0px 2px 6px rgba(15, 23, 20, 0.06), 0px 8px 24px -4px rgba(15, 23, 20, 0.10)` (`#0F17140F`, `#0F17141A`)
