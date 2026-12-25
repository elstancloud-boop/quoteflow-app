async function attachmentText(a){try{
 if(/pdf/i.test(a.type)||/\.pdf$/i.test(a.name||'')){return (await require('pdf-parse')(a.content)).text}
 if(/\.(xlsx?|csv)$/i.test(a.name||'')){const X=require('xlsx');const wb=X.read(a.content,{type:'buffer'});return wb.SheetNames.map(n=>'Sheet '+n+'\n'+X.utils.sheet_to_csv(wb.Sheets[n])).join('\n')}
 if(/text\/plain/i.test(a.type))return a.content.toString('utf8')}catch(e){console.warn('attachment',a.name,e.message)}return ''}
module.exports={attachmentText};
