# Caso do Dia: catálogo do Copeiro e do Plantão UPA

O Copeiro e o modo Caso do Dia do Plantão usam **um catálogo oficial**, não duas listas editadas à mão. Os atendimentos completos do Plantão continuam no seu próprio sistema.

## Atualizar um tema ou caso

1. Edite somente `residencia-catalogo.json` no repositório **Padrao**, pasta `copeiro/`.
2. Preserve o `id` quando for só revisão editorial. Dê um novo `id` a um caso novo; não use de novo um identificador aposentado. Suba `revision` para sinalizar a mudança.
3. Novos temas que ainda não têm caso podem ter frequência e aparecer no Foco. Para um tema com treino, publique pelo menos um caso inicial e uma variante de revisão.
4. Use apelidos específicos. Não transforme uma estatística de um recorte em frequência de uma subespecialidade inteira. Quando não houver dado comparável, use `frequency: null`.
5. Revise a fonte clínica e rode, na raiz: `node copeiro/teste-catalogo.mjs`.
6. Publique pelo deploy normal do Copeiro. O arquivo oficial é:
   `https://davimec201-cmd.github.io/Padrao/copeiro/residencia-catalogo.json`.
   Depois da publicação e com conexão, abra o modo nos dois apps. Confira a revisão carregada. Sem rede, o aparelho só pode usar a versão já disponível localmente. Não é preciso editar o repositório do Plantão para publicar conteúdo de catálogo.

## Separar conteúdo e aprendizado

- O catálogo é público e contém apenas casos fictícios, contagens agregadas e referências. Nunca inclua dados de pacientes, respostas pessoais, tokens ou chaves.
- O histórico pessoal fica no aparelho; não use o campeonato como canal de sincronização. Abrir o Copeiro a partir do Plantão é acesso ao mesmo painel web no mesmo perfil de navegador, não sincronização dos saves nativos.
- O recorte inicial das provas é ingresso 2023–2027, só o bloco de Pediatria, 100 itens. Questões anuladas contam como exposição temática quando marcado, não como itens aproveitáveis para pontuar.
- Frequência orienta o que merece entrar no banco; o desempenho no retorno orienta a próxima revisão. XP recompensa a tentativa, não atesta domínio.
