import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../engines/java-kotlin.engine.js';

test('detects Java and Kotlin snippets', () => {
  assert.equal(engine.detect('public class A { public static void main(String[] args) {} }'), 'java');
  assert.equal(engine.detect('fun main() { println("hi") }'), 'kotlin');
  assert.equal(engine.detect('ordinary prose'), 'unknown');
});
test('translates a basic Java main class to Kotlin', () => {
  const result = engine.translate({
    source: 'public class Hello {\n    public static void main(String[] args) {\n        String message = "Hello";\n        System.out.println(message);\n    }\n}',
    from: 'java', to: 'kotlin'
  });
  assert.match(result.code, /class Hello/);
  assert.match(result.code, /fun main\(args: Array<String>\)/);
  assert.match(result.code, /var message: String = "Hello"/);
  assert.match(result.code, /println\(message\)/);
  assert.ok(result.diagnostics.some(item => item.code === 'PARTIAL_TRANSLATION'));
});
test('translates common Kotlin declarations to Java', () => {
  const result = engine.translate({
    source: 'class Hello {\n    fun main(args: Array<String>) {\n        val count: Int = 3\n        println(count)\n    }\n}',
    from: 'kotlin', to: 'java'
  });
  assert.match(result.code, /public class Hello/);
  assert.match(result.code, /public static void main\(String\[\] args\)/);
  assert.match(result.code, /final int count = 3;/);
  assert.match(result.code, /System\.out\.println\(count\)/);
});
test('returns a diagnostic for unknown input language', () => {
  const result = engine.translate({ source: 'plain text', from: 'auto', to: 'java' });
  assert.equal(result.code, '');
  assert.equal(result.diagnostics[0].severity, 'error');
});