import {hojeBrasilia} from './data-brasilia.mjs';
import {emailLembreteValido} from './lembretes-ferias.mjs';
export function aniversariosHoje(pessoas,hoje){
 const ano=Number(hoje.slice(0,4)),bissexto=ano%4===0&&(ano%100!==0||ano%400===0),md=hoje.slice(5);
 return pessoas.filter(p=>p.ativo===true&&typeof p.nascimento==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.nascimento)&&p.nascimento<=hoje&&(p.nascimento.slice(5)===md||(!bissexto&&md==='02-28'&&p.nascimento.slice(5)==='02-29'))).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
}
export async function processarAniversarios({db,transporte,remetente,painel,agora=new Date()}){
 const hoje=hojeBrasilia(agora),horario=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(agora);
 if(horario<'07:55')return {estado:'cedo'};
 const ref=db.doc('envios_aniversarios/'+hoje);
 const anterior=(await ref.get()).data();
 if(anterior)return {estado:anterior.estado};
 const pessoas=(await db.collection('pessoas').where('ativo','==',true).get()).docs.map(d=>d.data());
 const lista=aniversariosHoje(pessoas,hoje);
 if(!lista.length){await ref.set({estado:'sem_aniversarios',dia:hoje});return {estado:'sem_aniversarios'};}
 const admin=(await db.collection('usuarios').where('principal','==',true).get()).docs.map(d=>d.data()).find(p=>p.ativo===true&&p.perfil==='administrador'&&emailLembreteValido(p.email));
 if(!admin)return {estado:'sem_destinatario'};
 const reservado=await db.runTransaction(async tx=>{if((await tx.get(ref)).exists)return false;tx.set(ref,{estado:'em_envio',dia:hoje,quantidade:lista.length,atualizadoEm:agora.toISOString()});return true;});
 if(!reservado)return {estado:'reservado'};
 try{
  const info=await transporte.sendMail({from:{name:'Pessoas · Positivo',address:remetente},to:{address:admin.email},subject:'Aniversariantes de hoje · '+hoje.split('-').reverse().join('/'),text:'Aniversariantes de hoje:\n\n'+lista.map(p=>'- '+p.nome+' · Centro de Custo: '+p.regiao).join('\n')+'\n\nConsulte Pessoas > Aniversariantes no painel: '+painel,messageId:'<aniversarios-'+hoje+'@'+remetente.split('@')[1]+'>'});
  if(!info.accepted?.some(e=>String(e).toLowerCase()===admin.email.toLowerCase()))throw new Error('Entrega não confirmada');
  await ref.set({estado:'enviado',dia:hoje,quantidade:lista.length,atualizadoEm:agora.toISOString()});return {estado:'enviado'};
 }catch(e){await ref.set({estado:'incerto',dia:hoje,quantidade:lista.length,atualizadoEm:agora.toISOString()});return {estado:'incerto'};}
}
