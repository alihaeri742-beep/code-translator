/** Self-contained, offline Java/Kotlin starter translator. Not a full compiler. */
export const metadata = Object.freeze({
  id: 'java-kotlin', version: '1.0.0', name: 'Java ↔ Kotlin Starter Engine',
  languages: ['java', 'kotlin'], capabilities: ['single-file', 'multi-file-basic', 'offline']
});
const TO_KT = { String: 'String', int: 'Int', long: 'Long', double: 'Double', float: 'Float', boolean: 'Boolean', char: 'Char', byte: 'Byte', short: 'Short', void: 'Unit' };
const TO_JAVA = { String: 'String', Int: 'int', Long: 'long', Double: 'double', Float: 'float', Boolean: 'boolean', Char: 'char', Byte: 'byte', Short: 'short', Unit: 'void' };
function toKt(type) { const t = type.trim(); return t.endsWith('[]') ? 'Array<' + (TO_KT[t.slice(0,-2)] || t.slice(0,-2)) + '>' : (TO_KT[t] || t); }
function toJava(type) { const t = type.trim().replace(/\?$/, ''); const m = t.match(/^Array<(.+)>$/); return m ? toJava(m[1]) + '[]' : (TO_JAVA[t] || t); }
function splitComment(line) {
  let quote = '', escaped = false;
  for (let i=0;i<line.length-1;i++) { const c=line[i]; if (quote) { if (escaped) escaped=false; else if (c==='\\') escaped=true; else if(c===quote) quote=''; continue; } if(c==='"'||c==="'") { quote=c; continue; } if(c==='/'&&line[i+1]==='/') return [line.slice(0,i),line.slice(i)]; }
  return [line,''];
}
function note(list, code, message, severity='warning', line=null) { list.push({code,message,severity,line}); }
export function detect(source) {
  const s=String(source||'');
  const kt=/\bfun\s+\w+|\b(val|var)\s+\w+\s*[:=]|\bobject\s+\w+|\bdata\s+class\b|\bwhen\s*\(/.test(s);
  const java=/\bpublic\s+class\b|\bSystem\.out\.(print|println)\s*\(|\bpublic\s+static\s+void\s+main\s*\(|\bnew\s+[A-Z]\w*\s*\(/.test(s);
  if(kt&&!java)return 'kotlin'; if(java&&!kt)return 'java'; return kt?'kotlin':java?'java':'unknown';
}
function javaToKotlin(source) {
  const diagnostics=[];
  const output=String(source).replace(/\r\n?/g,'\n').split('\n').map((line,index)=>{
    const pair=splitComment(line), indent=(pair[0].match(/^\s*/)||[''])[0], raw=pair[0].trim(); let code=raw;
    if(!code)return line;
    code=code.replace(/\bpublic\s+static\s+void\s+main\s*\(\s*String\s*\[\]\s*(\w+)\s*\)/,'fun main($1: Array<String>)');
    code=code.replace(/\bSystem\.out\.println\s*\(/g,'println(').replace(/\bSystem\.out\.print\s*\(/g,'print(');
    const method=code.match(/^(?:(?:public|protected|private)\s+)?(?:static\s+)?(?:final\s+)?([\w$.<>?\[\]]+)\s+(\w+)\s*\(([^()]*)\)\s*(\{)?\s*$/);
    if(method && !['if','for','while','switch','catch','return','new'].includes(method[2])) {
      const ret=method[1]==='void'?'':' : '+toKt(method[1]);
      const params=method[3].trim()?method[3].split(',').map(x=>{const p=x.trim().match(/^([\w$.<>?\[\]]+)\s+(\w+)$/);return p?p[2]+': '+toKt(p[1]):x.trim();}).join(', '):'';
      code='fun '+method[2]+'('+params+')'+ret+(method[4]?' {':'');
    }
    code=code.replace(/^(?:(?:public|protected|private)\s+)?(?:abstract\s+)?(?:final\s+)?class\s+/,'class ');
    const variable=code.match(/^(?:(final)\s+)?(String|int|long|double|float|boolean|char|byte|short)(\[\])?\s+(\w+)\s*=\s*(.+);$/);
    if(variable) code=(variable[1]?'val ':'var ')+variable[4]+': '+toKt(variable[2]+(variable[3]||''))+' = '+variable[5];
    code=code.replace(/\bnew\s+([A-Z][\w$.]*)\s*\(/g,'$1(').replace(/;\s*$/,'');
    if(/\bthrows\s+/.test(code)){code=code.replace(/\s+throws\s+[\w.,\s]+(?=\s*\{?$)/,'');note(diagnostics,'JAVA_CHECKED_EXCEPTIONS','عبارت throws از امضای تابع برداشته شد؛ مدیریت خطا را دستی بررسی کن.','warning',index+1);}
    return indent+code+pair[1];
  }).join('\n');
  if(/\b==\s*/.test(output))note(diagnostics,'JAVA_EQUALITY','معنای == در Java و Kotlin برای اشیاء یکسان نیست؛ برابری مرجعی/ساختاری را بررسی کن.');
  if(/\b(?:synchronized|volatile|transient|native)\b/.test(output))note(diagnostics,'JAVA_MODIFIER','یک modifier اختصاصی Java دیده شد که ممکن است نیازمند بازنویسی باشد.');
  if(/\b(?:stream\s*\(|\.parallel\s*\(|Optional\s*<)/.test(output))note(diagnostics,'JAVA_LIBRARY_API','APIهای کتابخانه‌ای Java به معادل Kotlin تبدیل نشده‌اند؛ وابستگی‌ها را بررسی کن.');
  if(/\bimplements\b|\bextends\b/.test(output))note(diagnostics,'JAVA_INHERITANCE','وراثت یا interface به‌صورت خودکار بازنویسی نشده است.');
  if(/\bimport\s+/.test(output))note(diagnostics,'IMPORT_REVIEW','درستی importها و وابستگی‌ها باید در پروژهٔ مقصد بررسی شود.');
  note(diagnostics,'PARTIAL_TRANSLATION','این موتور فقط الگوهای رایج و محدود را تبدیل می‌کند؛ خروجی را بازبینی و با کامپایلر مقصد اعتبارسنجی کن.','info');
  return {code:output,diagnostics,from:'java',to:'kotlin',engine:metadata.id,engineVersion:metadata.version};
}
function kotlinToJava(source) {
  const diagnostics=[];
  const output=String(source).replace(/\r\n?/g,'\n').split('\n').map((line,index)=>{
    const pair=splitComment(line), indent=(pair[0].match(/^\s*/)||[''])[0], raw=pair[0].trim(); let code=raw;
    if(!code)return line;
    code=code.replace(/\bfun\s+main\s*\(\s*(\w+)\s*:\s*Array<String>\s*\)/,'public static void main(String[] $1)');
    code=code.replace(/\bprintln\s*\(/g,'System.out.println(').replace(/\bprint\s*\(/g,'System.out.print(');
    const method=code.match(/^fun\s+(\w+)\s*\(([^()]*)\)\s*(?::\s*([\w$.<>?\[\]]+))?\s*(\{)?\s*$/);
    if(method&&method[1]!=='main'){
      const params=method[2].trim()?method[2].split(',').map(x=>{const p=x.trim().match(/^(\w+)\s*:\s*([\w$.<>?\[\]]+)$/);return p?toJava(p[2])+' '+p[1]:x.trim();}).join(', '):'';
      code='public static '+toJava(method[3]||'Unit')+' '+method[1]+'('+params+')'+(method[4]?' {':'');
    }
    const variable=code.match(/^(val|var)\s+(\w+)\s*:\s*([\w$.<>?\[\]]+)\s*=\s*(.+)$/);
    if(variable){const nullable=variable[3].endsWith('?');code=(variable[1]==='val'?'final ':'')+toJava(variable[3])+' '+variable[2]+' = '+variable[4]+';';if(nullable)note(diagnostics,'KOTLIN_NULLABILITY','نوع nullable به Java منتقل شد؛ کنترل null را بررسی کن.','warning',index+1);}
    code=code.replace(/^class\s+/,'public class ');
    if(!/[;{}:]$/.test(code)&&/^(?:return\b|throw\b|System\.out\.|\w+\s*=|break\b|continue\b)/.test(code))code+=';';
    return indent+code+pair[1];
  }).join('\n');
  if(/\bdata\s+class\b|\bobject\s+/.test(output))note(diagnostics,'KOTLIN_DECLARATION','data class و object معادل مستقیم دقیق Java ندارند؛ کد را دستی تکمیل کن.');
  if(/\?\.|\?:|!!|\bwhen\s*\(|\blet\s*\{|\bapply\s*\{/.test(output))note(diagnostics,'KOTLIN_FEATURE','یک قابلیت اختصاصی Kotlin دیده شد که به تبدیل دستی نیاز دارد.');
  if(/\$\{?\w+\}?/.test(output))note(diagnostics,'KOTLIN_STRING_TEMPLATE','String template ممکن است در Java به concatenation یا formatter نیاز داشته باشد.');
  if(/^\s*fun\s+|^\s*(?:val|var)\s+/m.test(output))note(diagnostics,'TOP_LEVEL_KOTLIN','اعلان top-level در Java به کلاس یا ساختار میزبان نیاز دارد.');
  note(diagnostics,'PARTIAL_TRANSLATION','این موتور فقط الگوهای رایج و محدود را تبدیل می‌کند؛ خروجی را بازبینی و با کامپایلر مقصد اعتبارسنجی کن.','info');
  return {code:output,diagnostics,from:'kotlin',to:'java',engine:metadata.id,engineVersion:metadata.version};
}
export function translate({source,from='auto',to,filename=''}={}) {
  const text=String(source??''), detected=from==='auto'?detect(text):from;
  if(!['java','kotlin'].includes(detected))return {code:'',diagnostics:[{code:'UNKNOWN_SOURCE',message:'زبان ورودی تشخیص داده نشد؛ زبان مبدأ را دستی انتخاب کن.',severity:'error',line:null}],from:detected,to,engine:metadata.id,engineVersion:metadata.version};
  if(!['java','kotlin'].includes(to))return {code:'',diagnostics:[{code:'UNSUPPORTED_TARGET',message:'زبان مقصد توسط این بسته پشتیبانی نمی‌شود.',severity:'error',line:null}],from:detected,to,engine:metadata.id,engineVersion:metadata.version};
  if(detected===to)return {code:text,diagnostics:[{code:'SAME_LANGUAGE',message:'زبان مبدأ و مقصد یکسان هستند؛ محتوا بدون تغییر بازگردانده شد.',severity:'info',line:null}],from:detected,to,engine:metadata.id,engineVersion:metadata.version};
  const result=detected==='java'?javaToKotlin(text):kotlinToJava(text);
  if(filename&&!/\.(?:java|kt|kts)$/i.test(filename))note(result.diagnostics,'FILE_EXTENSION','پسوند فایل با نوع منبع هم‌خوان نیست؛ نام خروجی را بررسی کن.');
  return result;
}
export default Object.freeze({metadata,detect,translate});