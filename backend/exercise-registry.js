'use strict';
const fs = require('node:fs');
const path = require('node:path');
const registry = new Map();
function splitType(type) {
    let depth = 0, start = 0, parts = [];
    for (let i = 0; i < type.length; i++) {
        if ('(['.includes(type[i]))
            depth++;
        if (')]'.includes(type[i]))
            depth--;
        if (depth === 0 && type.slice(i, i + 2) === '->') {
            parts.push(type.slice(start, i).trim());
            start = i + 2;
            i++;
        }
    }
    parts.push(type.slice(start).trim());
    return parts;
}
const directory = path.join(__dirname, '..', 'exercises');
for (const file of fs.readdirSync(directory).filter(f => f.endsWith('.json')).sort()) {
    const id = path.basename(file, '.json');
    const config = JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
    const match = /^([a-z][\w']*)\s*::\s*(.+)$/.exec(config.signature);
    if (!match || !config.description)
        throw Error('Invalid exercise: ' + id);
    const [, fn, type] = match, types = splitType(type);
    const args = config.argumentNames || types.slice(0, -1).map((_, i) => 'a' + (i + 1));
    if (!Array.isArray(args) || args.length !== types.length - 1 ||
        args.some(a => typeof a !== 'string' || !/^[a-z][\w']*$/.test(a) || a === fn) ||
        new Set(args).size !== args.length)
        throw Error('Invalid argument names: ' + id);
    if (!args.length || type.includes('=>'))
        throw Error('Use a concrete function signature: ' + id);
    const sourceText = value => Array.isArray(value) ? value.join("\n") + "\n" : value;
    const reference = sourceText(config.reference);
    const model = sourceText(config.model);
    if (typeof reference !== 'string' || !reference.trim() || typeof model !== 'string' || !model.trim())
        throw Error('Missing Haskell source: ' + id);
    const names = Object.keys(config.hints || {});
    if (!names.length) throw Error('Missing model property hints: ' + id);
    const hints = {}, hintTitles = {};
    for (const name of names) {
        const entry = config.hints?.[name];
        const steps = Array.isArray(entry) ? entry : entry?.steps;
        const title = Array.isArray(entry) ? null : entry?.title;
        if (!Array.isArray(steps) || steps.length !== 3 || steps.some(h => typeof h !== 'string' || !h.trim()) || (title != null && (typeof title !== 'string' || !title.trim())))
            throw Error('Missing model definition or valid three hints: ' + id + '/' + name);
        hints[name] = steps;
        if (title)
            hintTitles[name] = title;
    }
    const templates = {
        quickcheck: `import Test.QuickCheck
import Reference (${config.referenceImports || fn})

-- Define your helper functions here


-- Define your properties here
placeholder :: ${types.slice(0, -1).join(' -> ')} -> Bool
placeholder ${args.join(' ')} = True

main :: IO ()
main = do 
  -- Add your properties here with quickCheck to be able to run them
  quickCheck placeholder
`,
        fitspec: `import Test.FitSpec
import Reference (${config.referenceImports || fn})

-- Define your helper functions here


-- Add your properties to this list like the following property
properties :: (${type}) -> [Property]
properties ${fn} =
  [ property $ \\${args.map((a, i) => `(${a} :: ${types[i]})`).join(' ')} -> True ]

main :: IO ()
main = mainWith args
  { names = [${JSON.stringify([fn, ...args].join(' '))}], nMutants = 1000, nTests = 1000, timeout = 0 }
  (${fn} :: ${type}) properties
`
    };
    registry.set(id, {
        reference,
        model,
        definition: { names, hints, hintTitles, fn, type, model },
        public: {
            id,
            label: config.label || id[0].toUpperCase() + id.slice(1),
            title: config.description,
            type: config.signature,
            prompt: config.prompt || "",
            templates
        }
    });
}
module.exports = registry;
