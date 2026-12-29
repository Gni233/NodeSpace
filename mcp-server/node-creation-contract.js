// One declaration for the public MCP node-creation vocabulary and its decoder.
// Keep intentional single/batch visibility defaults explicit; do not migrate graph data.
const graph = { type: 'string', description: '图文件名（不含 .json 后缀）' };
const nodeFields = {
  label: { type: 'string', description: '节点显示标签' },
  x: { type: 'number', description: 'X 坐标，可省略（自动布局中为可再生缓存）' },
  y: { type: 'number', description: 'Y 坐标，可省略（自动布局中为可再生缓存）' },
  headingLevel: { type: 'number', description: '标题级别 1–6（超出按原行为裁剪）', default: 1 },
  tags: { type: 'array', items: { type: 'string' }, description: '标签' },
  note: { type: 'string', description: '备注文本' },
  color: { type: 'string', description: '自定义颜色；空字符串为继承主题' },
  radius: { type: 'number', description: '节点半径，默认基于标题级别' },
  hyperlink: { type: 'string', description: '超链接 URL' },
  fixed: { type: 'boolean', description: '固定位置', default: false },
  collapsed: { type: 'boolean', description: '折叠' },
};

const policies = {
  single: {
    description: '创建一个新节点；默认不折叠。',
    collapsedDescription: '是否折叠，单个创建默认 false',
    collapsedDefault: () => false,
  },
  batch: {
    description: '批量创建节点；未指定 collapsed 状态时，三级及以下节点默认折叠。',
    collapsedDescription: '是否折叠，批量创建默认标题级别 >= 3 时为 true',
    collapsedDefault: (heading) => heading >= 3,
  },
};
const schemaFields = mode => ({
  ...nodeFields,
  collapsed: { ...nodeFields.collapsed, description: policies[mode].collapsedDescription,
    ...(mode === 'single' ? {default: false} : {}) },
});

export const nodeCreationTools = [
  {
    name: 'create_node',
    description: policies.single.description,
    inputSchema: {
      type: 'object', properties: {graph, ...schemaFields('single')}, required: ['graph', 'label'],
    },
  },
  {
    name: 'create_nodes_batch',
    description: policies.batch.description,
    inputSchema: {
      type: 'object', properties: {
        graph,
        nodes: {type: 'array', description: '节点列表，全部参数校验后再写入',
          items: {type: 'object', properties: schemaFields('batch'), required: ['label']}},
      }, required: ['graph', 'nodes'],
    },
  },
];

export class NodeCreationInputError extends Error {
  constructor(field, expected) {
    super(`无效参数 ${field}：应为 ${expected}`);
    this.name = 'NodeCreationInputError';
    this.field = field;
    this.expected = expected;
  }
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const valid = (value, field) => field.type === 'array'
  ? Array.isArray(value) && value.every(item => typeof item === field.items.type)
  : field.type === 'number' ? typeof value === 'number' && Number.isFinite(value)
  : typeof value === field.type;

function decodeNode(value, mode, path) {
  if (!isRecord(value)) throw new NodeCreationInputError(path, 'object');
  if (typeof value.label !== 'string') throw new NodeCreationInputError(path + '.label', 'string');
  const node = {};
  for (const [key, field] of Object.entries(nodeFields)) {
    const candidate = value[key];
    if (candidate === undefined) {
      if (field.default !== undefined) node[key] = field.default;
      continue;
    }
    if (!valid(candidate, field)) throw new NodeCreationInputError(path + '.' + key, field.type);
    node[key] = candidate;
  }
  // Preserve the pre-existing visibility behavior rather than silently make
  // large imported graphs expand or single newly recorded nodes collapse.
  node.headingLevel = Math.max(1, Math.min(6, node.headingLevel));
  node.collapsed ??= policies[mode].collapsedDefault(node.headingLevel);
  return node;
}

export function decodeNodeCreation(args, mode) {
  if (!isRecord(args)) throw new NodeCreationInputError('arguments', 'object');
  if (typeof args.graph !== 'string' || !args.graph.trim()) throw new NodeCreationInputError('graph', 'nonempty string');
  if (mode === 'single') return { graph: args.graph, nodes: [decodeNode(args, mode, 'node')] };
  if (mode !== 'batch') throw new TypeError('Unknown node creation mode');
  if (!Array.isArray(args.nodes)) throw new NodeCreationInputError('nodes', 'array');
  return { graph: args.graph, nodes: args.nodes.map((node, i) => decodeNode(node, mode, `nodes[${i}]`)) };
}
