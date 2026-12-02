'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const MUTANTS = 1000;
const TESTS = 1000;
const MAX_PROPERTIES = 20;

// Move the ordinary student program into a separate module. Its main is never called.
function studentModule(source) {
    const header = /^(?:(?:\s+|--[^\n]*\n|\{-[\s\S]*?-\})*)/.exec(source)[0];
    const body = source.slice(header.length);
    if (/^module\b/.test(body) && !/^module\s+Main\s+where\b/.test(body)) {
        throw Error('Use the supplied template or module Main where for coverage.');
    }
    return '{-# LANGUAGE ScopedTypeVariables #-}\n' + header + '\n' +
        (/^module\b/.test(body) ? body.replace(/^module\s+Main\s+where\b/, 'module Student where')
            : 'module Student where\n' + body);
}

function runner(definition) {
    return `module Main where
import qualified Reference as Ref
import Reference
import qualified Teacher
import qualified Student
import qualified Test.FitSpec.Engine as Fit
import Test.FitSpec.Mutable (mutants)
import Data.List (intercalate, transpose)
import System.IO (hSetBuffering, stdout, BufferMode(LineBuffering))
import Control.Monad (forM_)

reference :: ${definition.type}
reference = Ref.${definition.fn}

combined f = Teacher.properties f ++ Student.properties f

emit fields = putStrLn (intercalate "|" ("QLE" : fields))
ids = intercalate "," . map show

main :: IO ()
main = do
  hSetBuffering stdout LineBuffering
  let teachers = Teacher.properties reference
      students = Student.properties reference
      nt = length teachers
      ns = length (take (${MAX_PROPERTIES} + 1) students)
  if nt /= ${definition.names.length} || nt + ns > ${MAX_PROPERTIES} || ns == 0
    then emit ["LIMIT"]
    else do
      let baseline = Fit.propertiesToMap (teachers ++ students) ${TESTS}
          studentPass = drop nt baseline
      if not (and (take nt baseline))
        then emit ["MODELFAIL"]
        else do
          emit ["BASE", show ns, map (\\b -> if b then '1' else '0') studentPass]
          -- Evaluate each property on the same FitSpec mutants, once.
          let ms = take ${MUTANTS} (drop 1 (mutants reference))
              columns = zip [1..nt+ns] (transpose [Fit.propertiesToMap (combined m) ${TESTS} | m <- ms])
              total = length ms
              implies a b = and (zipWith (\\x y -> not x || y) a b)
              classes [] = []
              classes ((i,a):rest) =
                let same = [j | (j,b) <- rest, a == b]
                    remaining = [(j,b) | (j,b) <- rest, a /= b]
                in (i:same,a) : classes remaining
          if total == 0 then emit ["NOMUTANTS"] else
            forM_ (classes columns) $ \\(singles,a) -> do
              let impliedIds = [j | (j,b) <- columns, implies a b]
              emit ["CLASS", ids singles, ids impliedIds,
                    show (length (filter not a)), show total]
          emit ["DONE"]
`;
}

function propertyLabel(index) {
    let label = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
        label = String.fromCharCode(65 + (n - 1) % 26) + label;
    }
    return 'Property ' + label;
}

// FitSpec conjecture strength is based on the survival rate of the antecedent.
function confidence(killed, total) {
    if (total <= 0) return 'unknown';
    const survival = (total - killed) / total;
    if (survival < 0.11 || survival > 0.88) return 'low';
    if (survival < 0.33 || survival > 0.66) return 'mild';
    return 'high';
}

function feedback(output, definition) {
    const lines = output.split(/\r?\n/);
    const base = lines.find(line => /^QLE\|BASE\|\d+\|[01]+$/.test(line))?.split('|');
    if (!base || !lines.includes('QLE|DONE')) {
        return { ok: false, error: 'FitSpec coverage did not finish. Check your FitSpec code and property count.' };
    }
    const count = Number(base[2]);
    const nt = definition.names.length;
    if (count < 1 || count + nt > MAX_PROPERTIES || base[3].length !== count) {
        return { ok: false, error: 'Invalid coverage result.' };
    }
    const passing = Array.from({ length: count }, (_, i) => i + nt + 1).filter((_, i) => base[3][i] === '1');
    const studentName = i => `Student property ${i - nt}`;
    const parseIds = value => value ? value.split(',').map(Number) : [];
    const classes = lines.filter(line => /^QLE\|CLASS\|/.test(line)).map(line => {
        const [, , singles, implied, killed, total] = line.split('|');
        return { singles: parseIds(singles), implied: parseIds(implied), killed: Number(killed), total: Number(total) };
    });
    // A trivial property that kills nothing does not earn credit. Exclude invalid reference properties.
    const eligible = classes.filter(c => c.killed > 0 && c.singles.some(i => passing.includes(i)));
    const checks = definition.names.map((name, index) => {
        const teacher = index + 1;
        const evidence = [];
        const weaker = [];
        for (const c of eligible) {
            const relation = c.singles.includes(teacher) ? 'apparently equivalent' :
                c.implied.includes(teacher) ? 'apparently implies' : null;
            if (!relation) continue;
            for (const i of c.singles.filter(i => passing.includes(i))) {
                const strength = confidence(c.killed, c.total);
                const wording = relation === 'apparently equivalent' ? 'is apparently equivalent to' : 'apparently implies';
                evidence.push(`${studentName(i)} ${wording} the model property (${strength} confidence).`);
            }
        }
        // Reverse-only implication is useful feedback, but never earns coverage.
        for (const i of passing) {
            const studentClass = classes.find(c => c.singles.includes(i));
            const teacherClass = classes.find(c => c.singles.includes(teacher));
            if (!studentClass || !teacherClass || studentClass.killed <= 0) continue;
            if (!teacherClass.implied.includes(i) || studentClass.implied.includes(teacher)) continue;
            const strength = confidence(teacherClass.killed, teacherClass.total);
            weaker.push(`${studentName(i)} is apparently weaker than the model property (${strength} confidence). ` +
                'The model property implies yours, but yours does not appear to imply the model property.');
        }
        return {
            id: String(index),
            title: evidence.length ? definition.hintTitles[name] || propertyLabel(index) : propertyLabel(index),
            status: evidence.length ? 'detected' : 'not-demonstrated',
            evidence,
            weaker,
            hint: evidence.length ? [] : definition.hints[name],
            message: evidence.length ? 'FitSpec found a matching or stronger student property.' :
                weaker.length ? 'Try strengthening your property or adding another property to cover this requirement.' :
                'No passing individual student property was found to imply this requirement.'
        };
    });
    return {
        ok: true,
        properties: passing.map(studentName),
        failed: Array.from({ length: count }, (_, i) => i + nt + 1)
            .filter(i => !passing.includes(i)).map(studentName),
        checks,
        hintBudget: 1 + eligible.length,
        note: `Apparent coverage on up to ${MUTANTS} shared mutants and ${TESTS} tests per property. ` +
            'Confidence describes FitSpec’s evidence strength, not a probability or proof. ' +
            'Evidence is strongest near 50% mutant survival and weakest near 0% or 100%.'
    };
}

async function runCoverage({ folder, source, execute, signal, definition }) {
    try {
        await fs.writeFile(path.join(folder, 'Student.hs'), studentModule(source));
    } catch (error) {
        return { ok: false, error: error.message };
    }
    await fs.writeFile(path.join(folder, 'Teacher.hs'), definition.model);
    await fs.writeFile(path.join(folder, 'Main.hs'), runner(definition));
    const result = await execute(folder, 'fitspec', signal, 300000);
    // Do not return combined compiler diagnostics or teacher source to the browser.
    if (!result.ok) {
        const stage = result.output.includes('QLE|BASE|') ? 'mutant comparison' : 'compilation or reference checks';
        // Log only execution metadata; do not expose hidden teacher source.
        console.warn('Coverage failure:', stage, result.reason || 'process exit', result.exitCode ?? '');
        const cause = result.reason === 'timeout' ? 'timed out' :
            result.reason === 'output' ? 'exceeded the output limit' :
            result.exitCode === 137 ? 'was killed (possibly memory limit)' : 'failed';
        return { ok: false, error: `Combined FitSpec ${stage} ${cause}. Contact the instructor if standalone FitSpec works.` };
    }
    if (result.output.includes('QLE|NOMUTANTS')) return { ok: false, error: 'FitSpec generated no mutants for coverage.' };
    if (result.output.includes('QLE|LIMIT')) {
        return { ok: false, error: `Coverage supports 1 or more student properties, up to ${MAX_PROPERTIES} combined.` };
    }
    if (result.output.includes('QLE|MODELFAIL')) {
        return { ok: false, error: 'A teacher property failed on the reference. Contact the instructor.' };
    }
    return feedback(result.output, definition);
}

module.exports = { runCoverage, studentModule, runner, feedback };
