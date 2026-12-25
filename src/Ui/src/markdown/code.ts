// Colours code, and works out what language it is in when nobody said so.
import { createLowlight } from 'lowlight';
import autohotkey from 'highlight.js/lib/languages/autohotkey';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cmake from 'highlight.js/lib/languages/cmake';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import dart from 'highlight.js/lib/languages/dart';
import delphi from 'highlight.js/lib/languages/delphi';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import dos from 'highlight.js/lib/languages/dos';
import glsl from 'highlight.js/lib/languages/glsl';
import go from 'highlight.js/lib/languages/go';
import graphql from 'highlight.js/lib/languages/graphql';
import haskell from 'highlight.js/lib/languages/haskell';
import http from 'highlight.js/lib/languages/http';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import latex from 'highlight.js/lib/languages/latex';
import less from 'highlight.js/lib/languages/less';
import lua from 'highlight.js/lib/languages/lua';
import makefile from 'highlight.js/lib/languages/makefile';
import markdown from 'highlight.js/lib/languages/markdown';
import nginx from 'highlight.js/lib/languages/nginx';
import objectivec from 'highlight.js/lib/languages/objectivec';
import perl from 'highlight.js/lib/languages/perl';
import php from 'highlight.js/lib/languages/php';
import plaintext from 'highlight.js/lib/languages/plaintext';
import powershell from 'highlight.js/lib/languages/powershell';
import python from 'highlight.js/lib/languages/python';
import r from 'highlight.js/lib/languages/r';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import scala from 'highlight.js/lib/languages/scala';
import scss from 'highlight.js/lib/languages/scss';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import vbnet from 'highlight.js/lib/languages/vbnet';
import vbscript from 'highlight.js/lib/languages/vbscript';
import x86asm from 'highlight.js/lib/languages/x86asm';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

const low = createLowlight({
  autohotkey, bash, c, cmake, cpp, csharp, css, dart, delphi, diff, dockerfile, dos, glsl, go, graphql, haskell, http, ini, java, javascript, json, kotlin, latex, less, lua,
  makefile, markdown, nginx, objectivec, perl, php, plaintext, powershell, python, r, ruby, rust, scala, scss, sql, swift, typescript, vbnet, vbscript, x86asm, xml, yaml,
});

/** The languages by the names people know them by. */
export const languages: [id: string, name: string][] = ([
  ['autohotkey', 'AutoHotkey'], ['bash', 'Bash / Shell'], ['dos', 'Batch'], ['c', 'C'], ['csharp', 'C#'], ['cpp', 'C++'], ['cmake', 'CMake'], ['css', 'CSS'], ['dart', 'Dart'],
  ['delphi', 'Delphi / Pascal'], ['diff', 'Diff'], ['dockerfile', 'Dockerfile'], ['glsl', 'GLSL'], ['go', 'Go'], ['graphql', 'GraphQL'], ['haskell', 'Haskell'],
  ['xml', 'HTML / XML'], ['http', 'HTTP'], ['ini', 'INI / TOML'], ['java', 'Java'], ['javascript', 'JavaScript'], ['json', 'JSON'], ['kotlin', 'Kotlin'], ['latex', 'LaTeX'],
  ['less', 'Less'], ['lua', 'Lua'], ['makefile', 'Makefile'], ['markdown', 'Markdown'], ['nginx', 'Nginx'], ['objectivec', 'Objective-C'], ['perl', 'Perl'], ['php', 'PHP'],
  ['powershell', 'PowerShell'], ['python', 'Python'], ['r', 'R'], ['ruby', 'Ruby'], ['rust', 'Rust'], ['scala', 'Scala'], ['scss', 'SCSS'], ['sql', 'SQL'], ['swift', 'Swift'],
  ['typescript', 'TypeScript'], ['vbnet', 'VB.NET'], ['vbscript', 'VBScript'], ['x86asm', 'x86 assembly'], ['yaml', 'YAML'],
] satisfies [string, string][]);

export const nameOf = (language: string) => languages.find(([id]) => id === language)?.[1] ?? (language === 'plaintext' ? 'Plain text' : language);

/** The language behind a word such as "js" or "c++", or null if it can't be coloured. */
export function known(word: string | null | undefined): string | null {
  const wanted = word?.toLowerCase().split(/[\s{,:]/)[0], id = wanted && (Object.hasOwn(aliases, wanted) ? aliases[wanted] : wanted);
  return id && low.registered(id) ? id : null;
}

const aliases: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', cs: 'csharp', 'c#': 'csharp', 'c++': 'cpp', cc: 'cpp', h: 'c', hpp: 'cpp',
  py: 'python', sh: 'bash', zsh: 'bash', bat: 'dos', cmd: 'dos', ps: 'powershell', ps1: 'powershell', pwsh: 'powershell', html: 'xml', xhtml: 'xml', svg: 'xml', yml: 'yaml', toml: 'ini',
  md: 'markdown', rb: 'ruby', rs: 'rust', kt: 'kotlin', golang: 'go', docker: 'dockerfile', mk: 'makefile', make: 'makefile', patch: 'diff', pas: 'delphi', pascal: 'delphi', vb: 'vbnet', text: 'plaintext', txt: 'plaintext', ahk: 'autohotkey',
  // The names that Visual Studio Code has for them.
  javascriptreact: 'javascript', typescriptreact: 'typescript', jsonc: 'json', jsonl: 'json', shellscript: 'bash', 'objective-c': 'objectivec', 'objective-cpp': 'objectivec', 'cuda-cpp': 'cpp',
  dockercompose: 'yaml', properties: 'ini', sass: 'scss', tex: 'latex', shaderlab: 'glsl', vue: 'xml', svelte: 'xml', razor: 'xml', xsl: 'xml', handlebars: 'xml', 'django-html': 'xml',
};

// ---- colours ------------------------------------------------------------------------------------------------------------

export interface Piece { text: string; look: string }
type Tree = ReturnType<typeof low.highlight>['children'];

const flat = (nodes: Tree, look = ''): Piece[] => nodes.flatMap((n) =>
  n.type === 'text' ? [{ text: n.value, look }]
  : n.type === 'element' ? flat(n.children as Tree, `${look} ${(n.properties.className as string[] | undefined)?.join(' ') ?? ''}`.trim()) : []);

/** Longer than anybody reads in a note. It would only keep the page busy. */
const MOST = 60_000;

export const colour = (text: string, language: string): Piece[] =>
  text.length > MOST || language === 'plaintext' ? [{ text, look: '' }] : flat(low.highlight(language, text).children);

// ---- which language it is -----------------------------------------------------------------------------------------------

/** What gives a language away, and how much. Checked before the slow way of trying all of them out. */
const signs: Record<string, [RegExp, number][]> = {
  csharp: [[/^\s*using [A-Z][\w.]*;/gm, 4], [/\bnamespace [A-Z][\w.]*/g, 3], [/\bConsole\.(Write|Read)/g, 4], [/\b(public|private|internal|protected) (static |async |sealed |override |readonly |partial )*(class|record|void|string|int|bool|Task|var|[A-Z]\w*[<?]?)/g, 2], [/\bstring\.\w+\(|\bnew\(\)|=> \w|\bnameof\(|\$"/g, 1], [/\bforeach \(var \b/g, 4], [/\bvar \w+ = new [A-Z]/g, 3], [/\{ get; /g, 4], [/\[(DllImport|Fact|Serializable)\b/g, 4]],
  cpp: [[/^\s*#include\s*<\w+>/gm, 4], [/\bstd::|\bcout\b|\bnullptr\b/g, 4], [/\w->\w|\w::\w/g, 1], [/\b(uintptr_t|DWORD|HANDLE|LPVOID|reinterpret_cast|static_cast|constexpr|template\s*<)/g, 3], [/^\s*#(define|pragma|ifdef|ifndef|endif)\b/gm, 2], [/\bint main\s*\(/g, 2]],
  c: [[/^\s*#include\s*<(stdio|stdlib|string|stdint|unistd|math)\.h>/gm, 5], [/\bprintf\s*\(|\bmalloc\s*\(|\bstruct \w+ \*/g, 2], [/\bint main\s*\(/g, 2]],
  java: [[/\bSystem\.out\.print/g, 5], [/^\s*import (static )?(java|org|com|javax)\.[\w.]+(\.\*)?;/gm, 5], [/\bpublic static void main\s*\(\s*String/g, 6], [/@Override\b/g, 4], [/\b(public|private|protected) (static |final )*(class|void|int|String|boolean)\b/g, 1], [/\bnew ArrayList<|\bString\[\]/g, 3]],
  javascript: [[/\b(const|let) [\w{[][^=\n]*= /g, 2], [/\b(const|let) \w+ = .*;\s*$/gm, 2], [/\bconsole\.(log|error|warn)\(/g, 4], [/===|!==/g, 2], [/\)\s*=>\s*[{(]?|\bfunction\b\s*\w*\s*\(/g, 2], [/\bdocument\.|\bwindow\.|\brequire\(|\bmodule\.exports\b|\bawait \w/g, 2], [/^\s*(import|export) .*(from ['"]|\{|default|const|function)/gm, 3], [/\bvar \w+ = /g, 1]],
  typescript: [[/\b(const|let|function|private|public|readonly) [\w(]+[^=\n]*:\s*(string|number|boolean|void|unknown|any|Promise<|Record<|\w+\[\])/g, 4], [/^\s*(export )?interface \w+( extends \w+)? \{/gm, 4], [/^\s*(export )?type \w+(<\w+>)? = /gm, 5], [/\bas (const|string|number|unknown)\b/g, 3], [/^\s*import type /gm, 5], [/[(,]\s*\w+\??: (string|number|boolean|\w+(\[\]|<\w+>)?)\s*[,)]/g, 4]],
  scss: [[/^\s*\$[\w-]+\s*:/gm, 5], [/@(include|mixin|extend|use)\b/g, 5], [/&(:|\.|-)[\w-]+/g, 4]],
  python: [[/^\s*(async )?def \w+\(.*\).*:\s*$/gm, 5], [/^\s*(from [\w.]+ )?import [\w., *]+( as \w+)?\s*$/gm, 3], [/^\s*(if|elif|else|for|while|try|except|with|class)\b.*:\s*(#.*)?$/gm, 2], [/\bself\.\w|\bprint\(|\b__\w+__\b|\bNone\b/g, 2], [/\bin range\(|\blen\(/g, 3]],
  lua: [[/\blocal (function )?\w+/g, 4], [/\bthen\b\s*$/gm, 2], [/^\s*end[,)]?\s*$/gm, 2], [/~=|\bnil\b|\bipairs\(|\bpairs\(|\belseif\b/g, 3], [/^\s*--(?!-)/gm, 1], [/\.\. ?["'\w]/g, 1], [/\bfunction [\w.:]+\(/g, 2]],
  powershell: [[/\b(Get|Set|New|Remove|Write|Start|Stop|Test|Import|Add|Invoke|Select|Where|ForEach|Copy|Out)-[A-Z]\w+/g, 5], [/^\s*\$\w+(\.\w+)* = /gm, 2], [/ -(eq|ne|gt|lt|like|match|and|or|not)\b/g, 3], [/^\s*param\s*\(/gmi, 3], [/\$(env|PSScriptRoot|_)\b/g, 4]],
  bash: [[/^#!.*\b(ba|z)?sh\b/gm, 8], [/^\s*(sudo|apt|apt-get|cd|ls|mkdir|chmod|export|echo|curl|wget|grep|npm|npx|git|docker|pip|ssh|source|cat|rm|cp|mv) /gm, 2], [/^\s*(fi|done|esac)\s*$/gm, 4], [/\bthen\b\s*$|\bdo\s*$/gm, 1], [/\$\(|\$\{\w+|"\$\w+"/g, 2], [/\[\[? .* \]\]?;/g, 3]],
  dos: [[/^\s*@echo (off|on)/gmi, 8], [/^\s*(rem |::)/gmi, 3], [/%[A-Za-z_~]\w*%|%~\w+/g, 3], [/^\s*(set|setlocal|goto|call|pause|taskkill|xcopy|robocopy|if exist|if not exist)\b/gmi, 2], [/^\s*:\w+\s*$/gm, 2]],
  sql: [[/\bselect\b[\s\S]+?\bfrom\b/gi, 5], [/\b(insert into|create table|alter table|delete from|drop table)\b/gi, 6], [/\bupdate \w+\s+set\b/gi, 5], [/\b(inner|left|right|outer) join\b|\bgroup by\b|\border by\b|\bwhere\b/gi, 2]],
  xml: [[/<\/?[a-zA-Z][\w:-]*(\s[^<>]*)?\/?>/g, 1], [/<!DOCTYPE|<\?xml/gi, 8], [/<\/[a-zA-Z][\w:-]*>/g, 2]],
  css: [[/^[^{}\n;]+\{\s*$/gm, 0.5], [/^\s*(--)?[a-z-]+\s*:\s*[^;{}\n]+;\s*$/gm, 1], [/\b(display|margin|padding|color|background|border|font-size|width|height|position)\s*:/g, 2], [/@media\b|@keyframes\b|:hover\b|#[0-9a-f]{3,6}\b/gi, 2], [/^\s*[.#][\w-]+[^;]*\{/gm, 3]],
  go: [[/^package \w+/gm, 6], [/^func (\(\w+ \*?\w+\) )?\w+\(/gm, 5], [/ := /g, 2], [/\bfmt\.\w+/g, 4], [/\bif err != nil\b/g, 6]],
  rust: [[/\bfn \w+(<[^>]*>)?\(/g, 4], [/\blet mut \w/g, 5], [/\b(println|vec|format|panic)!/g, 5], [/\bimpl\b|\bpub (fn|struct|enum)\b|&(mut |str\b)|\bSome\(|\bOk\(/g, 3], [/^\s*use [\w:]+(::\{?[\w, ]+\}?)?;/gm, 4]],
  php: [[/<\?php/g, 12], [/\$\w+->\w+|\$this\b/g, 4], [/^\s*\$\w+ = .*;/gm, 2], [/\becho\b.*;/g, 1], [/\bfunction \w+\(\$/g, 4]],
  kotlin: [[/\bfun \w+\(/g, 5], [/\bval \w+( ?: ?\w+)? = /g, 3], [/\bdata class\b|\bprintln\(|\bwhen \(/g, 3]],
  swift: [[/\bfunc \w+\(.*\) ->/g, 5], [/\bguard let\b|\bif let\b|\bimport (UIKit|SwiftUI|Foundation)\b/g, 5], [/\blet \w+ ?(: ?\w+)? = /g, 1], [/\\\(\w+/g, 3]],
  ruby: [[/^\s*(def \w+[^:]*|end)$/gm, 2], [/\bputs\b|\brequire ['"]|\.each do\b|\bdo \|\w+\|/g, 4], [/^\s*(attr_\w+|module) /gm, 4], [/@\w+ = /g, 2]],
  x86asm: [[/^\s*(\w+:\s*)?(mov|push|pop|call|jmp|jne?|jz|jnz|lea|xor|cmp|test|add|sub|ret|nop|int)\s+(byte |word |dword |qword )?(ptr )?[\w[][^;(){}=\n]*$/gmi, 3], [/\b(e|r)(ax|bx|cx|dx|si|di|bp|sp)\b/g, 2], [/^\s*(ret|nop|leave)\s*$/gm, 3], [/\bsection \.(text|data)|\bglobal _?\w+/g, 5]],
  yaml: [[/^\s*(- )?[\w.-]+:( [^{;\n]*)?$/gm, 1], [/^---\s*$/gm, 2], [/^\s*- \w+/gm, 0.5]],
  ini: [[/^\s*\[[\w.\- ]+\]\s*$/gm, 4], [/^\s*[\w.-]+[ \t]*=[ \t]*[^;{}()\n]*$/gm, 1]],
  dockerfile: [[/^FROM \S+/gm, 5], [/^(RUN|COPY|WORKDIR|ENTRYPOINT|CMD|ENV|EXPOSE|ARG) /gm, 3]],
  diff: [[/^@@ .* @@/gm, 10], [/^(\+\+\+|---) \S/gm, 5], [/^diff --git/gm, 12]],
  makefile: [[/^[\w.-]+:( [\w. -]+)?\n\t/gm, 6], [/\$\((CC|CFLAGS|MAKE|OBJ\w*)\)/g, 5], [/^\.PHONY/gm, 8]],
  cmake: [[/\b(cmake_minimum_required|add_executable|target_link_libraries|project)\s*\(/gi, 6]],
  glsl: [[/\bgl_(Position|FragColor|FragCoord)\b|\b(uniform|varying|in|out) (vec|mat)\d/g, 6], [/^#version \d/gm, 8]],
  autohotkey: [[/^\s*[\^!+#<>*~$]*\w+( & \w+)?::/gm, 6], [/\b(MsgBox|SendInput|WinActivate|SetTimer)\b/g, 3]],
  http: [[/^(GET|POST|PUT|DELETE|PATCH|HEAD) \S+( HTTP\/\d)?$/gm, 6], [/^HTTP\/\d(\.\d)? \d{3}/gm, 10]],
  vbnet: [[/\bEnd (Sub|Function|If|Class|Module)\b/g, 5], [/\bDim \w+ As \w+/g, 5]],
  dart: [[/\bvoid main\(\)|\bimport 'package:/g, 6], [/\bfinal \w+ \w+ ?[;=]/g, 1], [/\bWidget build\(/g, 6]],
  latex: [[/\\(begin|end|documentclass|usepackage|section)\{/g, 6]],
};

const isJson = (text: string) => {
  if (!/^\s*[[{]/.test(text)) return false;
  try { return typeof JSON.parse(text) === 'object'; } catch { return false; }
};

/** Enough to tell a language by. */
const LOOK_AT = 4000;
const sample = (text: string) => text.slice(0, LOOK_AT);

/** One language is another with more to it. Whatever speaks for the plain one speaks for both, once there is any of the rest. */
const builtOn: Record<string, string> = { typescript: 'javascript', scss: 'css' };

function points(text: string): [language: string, points: number][] {
  const all = new Map(Object.entries(signs).map(([language, list]) =>
    [language, list.reduce((sum, [sign, worth]) => sum + worth * Math.min(4, text.match(sign)?.length ?? 0), 0)]));
  for (const [language, base] of Object.entries(builtOn)) if (all.get(language)) all.set(language, all.get(language)! + all.get(base)!);
  return [...all].sort((a, b) => b[1] - a[1]);
}

/** What was found out before. The same code is seen again on its card, in the note and on the desktop. */
const guesses = new Map<string, string>();

/** What a piece of code is most likely written in. "plaintext" if nothing speaks for any language. */
export function detect(code: string): string {
  const text = sample(code);
  if (!text.trim()) return 'plaintext';
  if (isJson(code.length > MOST ? '' : code)) return 'json';
  const before = guesses.get(text), guess = before ?? guessFrom(text);
  if (guesses.size > 500) guesses.clear();
  guesses.set(text, guess);
  return guess;
}

function guessFrom(text: string): string {
  const [[first, most], [, next]] = points(text);
  if (most >= 4 && most >= next * 1.25) return first;
  // Nothing clear: let every likely language read it, and add what was seen so far.
  const seen = new Map(points(text));
  const tried = Object.keys(signs).map((language): [string, number] => [language, (low.highlight(language, text).data?.relevance ?? 0) + 1.5 * (seen.get(language) ?? 0)]);
  const [best, score] = tried.sort((a, b) => b[1] - a[1])[0];
  return score >= 5 ? best : 'plaintext';
}

const markdownSigns = /^(#{1,6} \S|[-*+] (\[[ x]\] )?\S|\d+[.)] \S|> |```|\|.*\|\s*$|!?\[.+\]\(.+\))/gm;

/** Whether text from elsewhere uses the signs of Markdown. */
export const looksLikeMarkdown = (text: string) => {
  const lines = text.split('\n').filter((l) => l.trim()).length, signs = text.match(markdownSigns)?.length ?? 0;
  return signs > 0 && (signs / lines >= 0.15 || /^```/m.test(text)) || (/\*\*[^*\n]+\*\*/.test(text) && /\s/.test(text));
};

/** Whether text from elsewhere is a piece of code, rather than something to read. */
export function looksLikeCode(text: string): boolean {
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.length < 2 || /^```/m.test(text)) return false;
  if (isJson(text)) return true;
  const [[first, most]] = points(sample(text));
  if (most < 4) return false;
  if (first === 'yaml' || first === 'ini') // or every list of names and numbers would be code
    return lines.every((l) => /^\s*(#|;|\[|- |[\w.-]+\s*[:=])/.test(l)) && !lines.some((l) => /^\s*(- )?[A-Z]/.test(l)) && lines.some((l) => /^\s+\S|^- |^\[/.test(l));
  const own = signs[first].filter(([, worth]) => worth >= 2).map(([sign]) => new RegExp(sign.source, sign.flags.replace('g', '')));
  const prose = lines.filter((l) => /^[A-Z"'][^;{}=<>]*\b[a-z]+ [a-z]+ [a-z]+\b[^;{}=<>]*[.!?:,]?$/.test(l.trim())).length;
  const shaped = lines.filter((l) => own.some((sign) => sign.test(l))
    || /[;{}(),:\]>\\]\s*$|^\s{2,}|^\t|^\s*(#|\/\/|--|\/\*|\*|@|\$|<)|\w\(|\s[:=!<>]?=+\s|^\s*(end|else|fi|done|ret|nop)\b/.test(l)).length;
  return prose / lines.length < 0.3 && shaped / lines.length >= 0.5;
}
