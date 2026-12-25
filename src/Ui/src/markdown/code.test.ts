import { describe, expect, it } from 'vitest';
import { colour, detect, known, languages, looksLikeCode, looksLikeMarkdown } from './code';

const code: Record<string, string[]> = {
  csharp: [
    'using System;\n\nnamespace Demo;\n\npublic class Program\n{\n    public static void Main() => Console.WriteLine("Hi");\n}',
    'public string Name { get; set; } = "";\nprivate readonly List<int> _all = [];',
    'foreach (var item in items)\n{\n    if (item is null) continue;\n    total += item.Price;\n}',
    'var client = new HttpClient();\nvar text = await client.GetStringAsync(url);\nConsole.WriteLine(text);',
  ],
  cpp: [
    '#include <iostream>\n\nint main() {\n    std::cout << "hi" << std::endl;\n    return 0;\n}',
    'uintptr_t FindPlayer(HANDLE process, uintptr_t base) {\n    uintptr_t player = 0;\n    ReadProcessMemory(process, (LPCVOID)(base + 0x10), &player, sizeof(player), nullptr);\n    return player;\n}',
    'void ZCharacter::Update(float delta) {\n    if (m_pWeapon != nullptr)\n        m_pWeapon->Tick(delta);\n}',
  ],
  c: ['#include <stdio.h>\n\nint main(void) {\n    printf("hi\\n");\n    return 0;\n}'],
  javascript: [
    'const add = (a, b) => a + b;\nconsole.log(add(1, 2));',
    'function hello(name) {\n  if (name === undefined) return;\n  document.title = `Hi ${name}`;\n}',
    "const express = require('express');\nconst app = express();\napp.get('/', (req, res) => res.send('ok'));",
    'let x = 1;',
  ],
  typescript: [
    'interface User {\n  id: number;\n  name: string;\n}\n\nexport const find = (id: number): User | undefined => users.find((u) => u.id === id);',
    "type Mode = 'a' | 'b';\nconst modes: Mode[] = ['a', 'b'];\nfunction next(mode: string): number { return 1; }",
  ],
  python: [
    'import os\n\ndef main():\n    for name in os.listdir("."):\n        print(name)\n\nif __name__ == "__main__":\n    main()',
    'class Dog:\n    def __init__(self, name):\n        self.name = name',
    'numbers = [1, 2, 3]\nfor n in numbers:\n    print(n * 2)',
  ],
  lua: [
    'local player = getPlayer()\nif player ~= nil then\n  print("hp: " .. player.hp)\nend',
    'function onTick()\n  local base = getAddress("Gunz.exe")\n  writeInteger(base + 0x10, 100)\nend',
  ],
  powershell: [
    '$files = Get-ChildItem -Path C:\\Temp -Recurse\nforeach ($file in $files) {\n    Remove-Item $file.FullName\n}',
    'Get-Process | Where-Object { $_.CPU -gt 10 } | Sort-Object CPU',
  ],
  bash: ['#!/bin/bash\nfor f in *.txt; do\n  echo "$f"\ndone', 'sudo apt update\nsudo apt install -y nginx\ncd /etc/nginx', 'npm install\nnpm run build'],
  dos: ['@echo off\nset NAME=World\necho Hello %NAME%\npause'],
  sql: ['SELECT name, COUNT(*) FROM users\nWHERE active = 1\nGROUP BY name\nORDER BY name;', 'insert into users (id, name) values (1, \'Ann\');'],
  json: ['{\n  "name": "dock",\n  "version": 2,\n  "items": [1, 2, 3]\n}', '[{"a": 1}, {"a": 2}]'],
  xml: ['<!DOCTYPE html>\n<html>\n  <body><p class="x">Hi</p></body>\n</html>', '<div class="card">\n  <a href="#">Link</a>\n</div>'],
  css: ['.card {\n  display: flex;\n  padding: 8px;\n  color: #fff;\n}\n.card:hover { opacity: .5; }', 'body {\n  margin: 0;\n  background: #111;\n}'],
  java: ['public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hi");\n    }\n}'],
  go: ['package main\n\nimport "fmt"\n\nfunc main() {\n\tx := 1\n\tfmt.Println(x)\n}'],
  rust: ['fn main() {\n    let mut total = 0;\n    for i in 0..10 { total += i; }\n    println!("{}", total);\n}'],
  php: ['<?php\n$name = "World";\necho "Hello $name";'],
  x86asm: ['push ebp\nmov ebp, esp\nsub esp, 10h\nmov eax, [ebp+8]\ncall sub_401000\nleave\nret'],
  yaml: ['version: "3"\nservices:\n  web:\n    image: nginx\n    ports:\n      - "80:80"'],
  ini: ['[window]\nwidth=800\nheight=600\n\n[game]\nname=Gunz'],
  dockerfile: ['FROM node:24\nWORKDIR /app\nCOPY . .\nRUN npm ci\nCMD ["node", "index.js"]'],
  scss: ['$gap: 8px;\n.card {\n  padding: $gap;\n  &:hover { color: red; }\n}'],
  diff: ['--- a/x.txt\n+++ b/x.txt\n@@ -1,2 +1,2 @@\n-old\n+new'],
};

describe('tells the language of', () => {
  for (const [language, samples] of Object.entries(code)) it.each(samples)(`${language} %#`, (sample) => expect(detect(sample)).toBe(language));
  it('nothing in particular', () => {
    expect(detect('hello there')).toBe('plaintext');
    expect(detect('')).toBe('plaintext');
    expect(detect('milk\neggs\nbread')).toBe('plaintext');
  });
});

describe('pasted text', () => {
  const several = Object.entries(code).flatMap(([language, samples]) => samples.filter((s) => s.includes('\n')).map((s): [string, string] => [language, s]));
  it.each(several)('is code: %s %#', (_, sample) => expect(looksLikeCode(sample)).toBe(true));

  const prose = [
    'Hello Ann,\n\nthank you for the book. I will read it as soon as I have the time for it.\n\nBest wishes\nTom',
    'milk\neggs\nbread',
    'Shopping list:\nmilk, eggs, bread\nand something for the cat.',
    '- milk\n- eggs\n- bread',
    'We should select a table from the menu, and then update the plan.\nThe class starts at 9: bring a pen.',
    'Name: Ann\nPhone: 555 1234\nTown: York',
    'https://example.com/a\nhttps://example.com/b',
    'If you want to return it, please call us first.\nFor each order we need the number.\nWhile you wait, have a coffee.',
    '1. Open the box\n2. Take out the parts\n3. Read the manual',
    'Name: Ann\nPhone: 555 1234\nTown: York\nStreet: Main\nAge: 40\nPets: 2',
    'Monday: gym\nTuesday: dentist at 10\nWednesday: call mum, buy a card\n  (and a stamp)\nThursday: nothing',
    'buy: milk\nask: Tom, about the car (again)\ndo: taxes',
  ];
  it.each(prose)('is something to read: %#', (text) => expect(looksLikeCode(text)).toBe(false));

  it('is Markdown', () => {
    for (const text of ['# Title\n\nSome text', '- [ ] milk\n- [x] eggs', 'Use **this** one', '| a | b |\n|---|---|\n| 1 | 2 |', 'See:\n```js\nx\n```']) expect([text, looksLikeMarkdown(text)]).toEqual([text, true]);
    for (const text of ['Hello there', 'a * b * c', 'price: 5 - 3', 'One line\nand another']) expect([text, looksLikeMarkdown(text)]).toEqual([text, false]);
  });
});

it('colours every language it offers, and keeps the text as it is', () => {
  for (const [id] of languages) expect(colour('x = 1 // "a" <b>\n', id).map((p) => p.text).join('')).toBe('x = 1 // "a" <b>\n');
  expect(colour('const x = 1;', 'javascript').find((p) => p.text === 'const')?.look).toContain('hljs-keyword');
});

it('knows the short names people use', () => {
  expect(['js', 'C#', 'c++', 'py', 'html', 'TS', 'ps1', 'js {1,2}', 'nonsense', '', null].map(known)).toEqual(
    ['javascript', 'csharp', 'cpp', 'python', 'xml', 'typescript', 'powershell', 'javascript', null, null, null]);
});

it('knows the names Visual Studio Code has for them', () => {
  expect(['typescriptreact', 'javascriptreact', 'jsonc', 'shellscript', 'bat', 'objective-c', 'csharp', 'html', 'vb', 'properties', 'zig', 'constructor'].map(known)).toEqual(
    ['typescript', 'javascript', 'json', 'bash', 'dos', 'objectivec', 'csharp', 'xml', 'vbnet', 'ini', null, null]);
  const offered = new Set([...languages.map(([id]) => id), 'plaintext']);
  for (const word of ['js', 'tsx', 'sass', 'tex', 'vue', 'dockercompose', 'cuda-cpp', 'txt']) expect(offered.has(known(word)!), word).toBe(true);
});
