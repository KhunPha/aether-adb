import { XMLParser } from 'fast-xml-parser';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  allowBooleanAttributes: true,
  parseAttributeValue: false,
  trimValues: false,
  isArray: (tagName) => tagName === 'node'
});

/**
 * Parse Android bounds string "[x1,y1][x2,y2]" into coordinates and geometry.
 */
export function parseBounds(boundsStr) {
  if (!boundsStr || typeof boundsStr !== 'string') {
    return null;
  }
  const match = boundsStr.match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
  if (!match) return null;
  const x1 = Number(match[1]);
  const y1 = Number(match[2]);
  const x2 = Number(match[3]);
  const y2 = Number(match[4]);
  const width = Math.max(0, x2 - x1);
  const height = Math.max(0, y2 - y1);
  return {
    bounds: [x1, y1, x2, y2],
    rect: { x: x1, y: y1, width, height },
    center: {
      x: Math.round(x1 + width / 2),
      y: Math.round(y1 + height / 2)
    }
  };
}

function toBool(val) {
  return val === true || val === 'true';
}

function extractXmlDocument(raw) {
  if (!raw || typeof raw !== 'string') {
    throw new Error('Empty UI hierarchy output');
  }
  const startIdx = raw.indexOf('<?xml') !== -1 ? raw.indexOf('<?xml') : raw.indexOf('<hierarchy');
  const endTag = '</hierarchy>';
  const endIdx = raw.lastIndexOf(endTag);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Invalid UI XML output: ${raw.slice(0, 160)}`);
  }
  return raw.slice(startIdx, endIdx + endTag.length);
}

/**
 * Parse raw `uiautomator dump` XML into a normalized tree + flat node list.
 */
export function parseUiXml(rawXml) {
  const xml = extractXmlDocument(rawXml);
  const parsed = parser.parse(xml);
  const hierarchy = parsed?.hierarchy;
  if (!hierarchy) {
    throw new Error('UI XML is missing <hierarchy> root');
  }

  const flatNodes = [];

  function walkNode(rawNode, pathPrefix, depth) {
    const resourceId = rawNode['@_resource-id'] || '';
    const shortId = resourceId.includes('/') ? resourceId.split('/').pop() : resourceId;
    const className = rawNode['@_class'] || '';
    const shortClass = className.includes('.') ? className.split('.').pop() : className;
    const geom = parseBounds(rawNode['@_bounds']) || {
      bounds: [0, 0, 0, 0],
      rect: { x: 0, y: 0, width: 0, height: 0 },
      center: { x: 0, y: 0 }
    };

    const node = {
      uid: pathPrefix,
      index: Number(rawNode['@_index'] ?? 0),
      text: rawNode['@_text'] || '',
      contentDesc: rawNode['@_content-desc'] || '',
      resourceId,
      shortId,
      className,
      shortClass,
      packageName: rawNode['@_package'] || '',
      boundsStr: rawNode['@_bounds'] || '[0,0][0,0]',
      bounds: geom.bounds,
      rect: geom.rect,
      center: geom.center,
      clickable: toBool(rawNode['@_clickable']),
      longClickable: toBool(rawNode['@_long-clickable']),
      scrollable: toBool(rawNode['@_scrollable']),
      enabled: rawNode['@_enabled'] === undefined ? true : toBool(rawNode['@_enabled']),
      focused: toBool(rawNode['@_focused']),
      focusable: toBool(rawNode['@_focusable']),
      checkable: toBool(rawNode['@_checkable']),
      checked: toBool(rawNode['@_checked']),
      selected: toBool(rawNode['@_selected']),
      password: toBool(rawNode['@_password']),
      editable: className.includes('EditText') || className.includes('AutoCompleteTextView'),
      depth,
      children: []
    };

    flatNodes.push(node);

    const childRaw = Array.isArray(rawNode.node) ? rawNode.node : [];
    node.children = childRaw.map((child, idx) => walkNode(child, `${pathPrefix}.${idx}`, depth + 1));
    return node;
  }

  const rootNodesRaw = Array.isArray(hierarchy.node) ? hierarchy.node : [];
  const tree = rootNodesRaw.map((rawNode, idx) => walkNode(rawNode, String(idx), 0));

  const stats = {
    total: flatNodes.length,
    clickable: flatNodes.filter((n) => n.clickable).length,
    scrollable: flatNodes.filter((n) => n.scrollable).length,
    labeled: flatNodes.filter((n) => n.text || n.contentDesc).length
  };

  return {
    rotation: Number(hierarchy['@_rotation'] ?? 0),
    tree,
    flatNodes,
    stats
  };
}

/**
 * Match nodes against flexible UI selector criteria.
 */
export function findMatchingNodes(flatNodes, selector = {}) {
  if (!Array.isArray(flatNodes) || flatNodes.length === 0) return [];

  const matches = flatNodes.filter((node) => {
    if (selector.enabledOnly !== false && !node.enabled) return false;
    if (selector.clickableOnly && !node.clickable) return false;
    if (selector.scrollableOnly && !node.scrollable) return false;

    const nodeText = String(node.text || '');
    const nodeDesc = String(node.contentDesc || '');
    const nodeResId = String(node.resourceId || '');

    if (selector.text) {
      if (nodeText !== selector.text) return false;
    }
    if (selector.textContains) {
      const needle = selector.textContains.toLowerCase();
      if (!nodeText.toLowerCase().includes(needle)) return false;
    }
    if (selector.contentDesc) {
      if (nodeDesc !== selector.contentDesc) return false;
    }
    if (selector.descContains) {
      const needle = selector.descContains.toLowerCase();
      if (!nodeDesc.toLowerCase().includes(needle)) return false;
    }
    if (selector.anyLabelContains) {
      const needle = selector.anyLabelContains.toLowerCase();
      const hit =
        nodeText.toLowerCase().includes(needle) ||
        nodeDesc.toLowerCase().includes(needle);
      if (!hit) return false;
    }
    if (selector.resourceId) {
      const exact = nodeResId === selector.resourceId;
      const shortMatch = !selector.resourceId.includes(':') && node.shortId === selector.resourceId;
      if (!exact && !shortMatch) return false;
    }
    if (selector.idContains) {
      const needle = selector.idContains.toLowerCase();
      if (!nodeResId.toLowerCase().includes(needle)) return false;
    }
    if (selector.className) {
      const exact = node.className === selector.className;
      const shortMatch = node.shortClass === selector.className;
      if (!exact && !shortMatch) return false;
    }
    return true;
  });

  if (typeof selector.index === 'number' && selector.index >= 0) {
    return matches[selector.index] ? [matches[selector.index]] : [];
  }
  return matches;
}

/**
 * Find the most specific node containing point (x, y) — prefers smaller area and clickable elements.
 */
export function pickBestNodeAtPoint(flatNodes, x, y) {
  const candidates = flatNodes.filter((node) => {
    const [x1, y1, x2, y2] = node.bounds;
    return node.rect.width > 0 && node.rect.height > 0 && x >= x1 && x <= x2 && y >= y1 && y <= y2;
  });
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const areaA = a.rect.width * a.rect.height;
    const areaB = b.rect.width * b.rect.height;
    if (areaA !== areaB) return areaA - areaB;
    if (a.clickable !== b.clickable) return a.clickable ? -1 : 1;
    return b.depth - a.depth;
  });

  return candidates[0];
}
