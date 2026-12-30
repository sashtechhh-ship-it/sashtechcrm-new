// Quote every cell and prevent spreadsheet formula execution from submitted fields.
export function csvCell(value:unknown){
 let text=String(value??'');
 if(/^[\s\u0000-\u001f]*[=+@-]/.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
