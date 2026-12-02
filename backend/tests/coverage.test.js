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
    assert.match(runner(definition), /Fit.getResults reference combined 1000 1000/);
    assert.throws(() => studentModule('module Other where'));
});
