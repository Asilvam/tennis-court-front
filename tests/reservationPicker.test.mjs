import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../src/components/OptionPicker.tsx', import.meta.url), 'utf8');
const { code } = transformSync(source, { loader: 'tsx', jsx: 'automatic', format: 'cjs' });

test('the reservation picker preserves scroll on refresh and moves only for search or keyboard', () => {
    const slots = [];
    let cursor = 0;
    let pendingEffects = [];
    const list = { scrollTop: 240, getBoundingClientRect: () => ({ top: 0, bottom: 100 }) };
    const makeNode = (type, props) => ({ type, props });
    const react = {
        useState(initial) {
            const i = cursor++;
            slots[i] ??= initial;
            return [slots[i], next => { slots[i] = next; }];
        },
        useRef: () => ({ current: null }),
        useLayoutEffect: () => {},
        useEffect: effect => pendingEffects.push(effect),
        useMemo: fn => fn(),
    };
    const mod = { exports: {} };
    const req = name => name === 'react' ? react : name === 'react/jsx-runtime'
        ? { jsx: makeNode, jsxs: makeNode }
        : name === 'react-select' ? { createFilter: () => () => true } : {};
    const document = { getElementById: id => ({ getBoundingClientRect: () =>
        id.endsWith('-0') ? { top: -30, bottom: -10 } : { top: 110, bottom: 130 },
    }) };
    new Function('module', 'require', 'document', code)(mod, req, document);
    const options = ['A', 'B'].map(value => ({ value, label: value }));
    let selected;
    const render = () => {
        cursor = 0;
        pendingEffects = [];
        const tree = mod.exports.OptionPicker({
            id: 'opponent', options: [...options], value: '', onSelect: option => { selected = option.value; },
        });
        const [, search, results] = tree.props.children;
        results.props.ref.current = list;
        pendingEffects.forEach(effect => effect());
        return search.props.children[1].props;
    };
    render();
    let input = render();
    assert.equal(list.scrollTop, 240);
    input.onChange({ target: { value: 'B' } });
    assert.equal(list.scrollTop, 0);
    input = render();
    input.onKeyDown({ key: 'ArrowDown', preventDefault() {} });
    assert.equal(list.scrollTop, 30);
    input = render();
    input.onKeyDown({ key: 'Enter', preventDefault() {} });
    assert.equal(selected, 'B');
});
