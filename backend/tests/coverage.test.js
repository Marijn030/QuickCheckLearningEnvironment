'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { feedback, runner, studentModule } = require('../coverage-engine');
const exercises = require('../exercise-registry');
const definition = exercises.get('insert').definition;

function run(lines) {
    return feedback(['QLE|BASE|3|110', ...lines, 'QLE|DONE'].join('\n'), definition);
}

test('equivalence and forward implication cover a teacher property, not reverse implication', () => {
    const result = run(['QLE|CLASS|1,6|4|500|2000', 'QLE|CLASS|2|7|900|2000',
        'QLE|CLASS|7||300|2000', 'QLE|CLASS|3,8||400|2000']);
    assert.deepEqual(result.checks.map(c => c.title), ['Ordering', 'Property B', 'Property C', 'Elements', 'Property E']);
    assert.equal(result.hintBudget, 3);
    assert.deepEqual(result.failed, ['Student property 3']);
});

test('zero-kill property earns no hint or coverage', () => {
    const result = run(['QLE|CLASS|1,6||0|2000']);
    assert.equal(result.hintBudget, 1);
    assert.equal(result.checks[0].status, 'not-demonstrated');
});

test('same behavioral class earns only one hint', () => {
    const result = run(['QLE|CLASS|1,6,7||900|2000']);
    assert.equal(result.hintBudget, 2);
    assert.equal(result.checks[0].evidence.length, 2);
});

test('incomplete output cannot award coverage', () => {
    assert.equal(feedback('QLE|BASE|1|1', definition).ok, false);
});

test('student and model are separate modules with combined list', () => {
    const source = '{-# LANGUAGE ScopedTypeVariables #-}\nimport Test.FitSpec\nproperties f = []';
    assert.match(studentModule(source), /module Student where\nimport Test.FitSpec/);
    assert.match(studentModule('module Main where\nimport Test.FitSpec'), /module Student where/);
    assert.match(runner(definition), /Teacher.properties f \+\+ Student.properties f/);
    assert.match(runner(definition), /take 1000 \(drop 1 \(mutants reference\)\)/);
    assert.match(runner(definition), /Fit.propertiesToMap \(combined m\) 1000/);
    assert.doesNotMatch(runner(definition), /Fit.getResults/);
    assert.throws(() => studentModule('module Other where'));
});


test('feedback describes equivalent, stronger and weaker properties with confidence', () => {
    const result = run(['QLE|CLASS|1,6|4|113|1000', 'QLE|CLASS|2|7|500|1000',
        'QLE|CLASS|7||300|1000']);
    assert.match(result.checks[0].evidence[0], /equivalent to the model property \(low confidence\)/);
    assert.match(result.checks[3].evidence[0], /implies the model property \(low confidence\)/);
    assert.match(result.checks[1].weaker[0], /weaker than the model property \(high confidence\)/);
    assert.equal(result.checks[1].status, 'not-demonstrated');
    assert.equal(result.checks[1].title, 'Property B');
    assert.equal(result.checks[1].hint.length, 3);
});

test('mild confidence and failed students do not produce weaker feedback', () => {
    const result = run(['QLE|CLASS|1,6||300|1000', 'QLE|CLASS|2|8|500|1000',
        'QLE|CLASS|8||300|1000']);
    assert.match(result.checks[0].evidence[0], /mild confidence/);
    assert.deepEqual(result.checks[1].weaker, []);
});

test('exercise templates and teacher models use exercise-specific names', () => {
    for (const [fn, args] of [['insert', 'x xs'], ['sort', 'xs']]) {
        const exercise = exercises.get(fn);
        assert.ok(exercise.public.templates.quickcheck.includes(`placeholder ${args} = True`));
        assert.ok(exercise.public.templates.fitspec.includes(`properties ${fn} =`));
        assert.ok(exercise.public.templates.fitspec.includes(`names = ["${fn} ${args}"]`));
        assert.ok(exercise.model.includes(`properties ${fn} =`));
    }
});

test('date-time exercises expose constructors, domain instructions and named templates', () => {
    for (const [id, fn, type, arg, count] of [
        ['datetime-validation', 'checkDateTime', 'DateTime', 'dt', 10],
        ['datetime-compiler', 'compileDateTime', 'DateTimeInput', 'input', 5]
    ]) {
        const e = exercises.get(id);
        assert.equal(e.definition.names.length, count);
        assert.ok(e.public.prompt.length > 0);
        assert.ok(e.public.templates.quickcheck.includes(`${type}(..)`));
        assert.ok(e.public.templates.fitspec.includes(`names = ["${fn} ${arg}"]`));
        assert.ok(e.reference.includes(`instance Listable ${type} where`));
        assert.ok(e.reference.includes(`instance Arbitrary ${type} where`));
        assert.ok(runner(e.definition).includes('import Reference'));
    }
});
