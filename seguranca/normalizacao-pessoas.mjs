// Normalização conservadora de fichas originadas dos ciclos de férias.
// Não autoriza técnicos por nome de relatório nem deduz dados pessoais ausentes.
export const chave=v=>String(v??'').trim().toUpperCase();
const nome=v=>chave(v).normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ');
const regiao=v=>chave(v).match(/^[A-Z]{2}\b/)?.[0]||'';
const cmp=(a,b)=>String(a??'').localeCompare(String(b??''),'pt-BR',{numeric:true,sensitivity:'base'});
export function planejarNormalizacao(pessoas,ferias,reservas){
 const existentes=new Set(pessoas.map(p=>p.id)),matriculas=new Map(),grupos=new Map(),aCriar=[],pendencias=[];
 for(const p of pessoas){
  const m=chave(p.matriculaAtual||p.matricula);
  if(m)matriculas.set(m,p.id);
 }
 for(const f of ferias){const k=chave(f.matricula);if(k){if(!grupos.has(k))grupos.set(k,[]);grupos.get(k).push(f);}}
 for(const [k,ciclos] of grupos){
  if(existentes.has(k))continue;
  const ordenados=[...ciclos].sort((a,b)=>Number(!!b.arquivado)-Number(!!a.arquivado)||cmp(a.ciclo,b.ciclo)||cmp(a.id,b.id)),f=ordenados.at(-1);
  const n=String(f.nome||'').trim(),r=regiao(f.regiao);
  if(!/^[A-Z0-9_-]{1,40}$/.test(k)||!n||n.length>120||!['PR','SC','RS'].includes(r)||matriculas.has(k)||reservas.some(x=>x.id===k&&x.pessoa!==k)){
    pendencias.push('identidade');continue;
  }
  // Histórico de mudança regional pode ser legítimo; nome conflitante nunca é resolvido automaticamente.
  if(new Set(ciclos.map(c=>nome(c.nome)).filter(Boolean)).size>1){pendencias.push('nome_divergente');continue;}
  const area=['administrativo','tecnico'].includes(f.area)?f.area:'';
  // Caso haja uma área legada desconhecida, não habilita importações.
  const loc=Object.hasOwn(f,'localidade')?f.localidade:/\binterior\b/i.test(f.regiao)?'interior':/\bcapital\b/i.test(f.regiao)?'capital':'';
  const localidade=area==='tecnico'&&['capital','interior'].includes(loc)?loc:'';
  aCriar.push({id:k,dados:{nome:n,matricula:k,matriculaAtual:k,regiao:r,area,localidade,ativo:!f.arquivado,nascimento:'',admissao:'',email:'',telefone:'',telegram:'',cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',estado:'',versao:1}});
 }
 return {aCriar,pendencias};
}
