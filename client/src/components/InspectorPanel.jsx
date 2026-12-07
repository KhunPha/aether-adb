import React, { useMemo, useState } from 'react';
import {
  Search,
  ScanSearch,
  MousePointerClick,
  Workflow,
  Send,
  Copy,
  Check
} from 'lucide-react';

export default function InspectorPanel({
  isOnline,
  uiData,
  loadingUi,
  uiError,
  onDumpUi,
  selectedNode,
  onSelectNode,
  onTapNode,
  onLongPressNode,
  onTapAndType,
  onAddNodeStepToWorkflow
}) {
  const [filterMode, setFilterMode] = useState('clickable');
  const [query, setQuery] = useState('');
  const [typePayload, setTypePayload] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  const filteredNodes = useMemo(() => {
    const all = uiData?.flatNodes || [];
    const needle = query.trim().toLowerCase();
    return all.filter((n) => {
      if (filterMode === 'clickable' && !n.clickable && !n.editable) return false;
      if (filterMode === 'scrollable' && !n.scrollable) return false;
      if (filterMode === 'labeled' && !n.text && !n.contentDesc) return false;
      if (needle) {
        const hay = `${n.text} ${n.contentDesc} ${n.resourceId} ${n.className}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return n.rect.width > 0 && n.rect.height > 0;
    });
  }, [uiData, filterMode, query]);

  function buildSuggestedSelector(node) {
    if (node.resourceId) return { resourceId: node.resourceId, clickableOnly: node.clickable };
    if (node.contentDesc) return { contentDesc: node.contentDesc, clickableOnly: node.clickable };
    if (node.text) return { text: node.text, clickableOnly: node.clickable };
    return { className: node.className, clickableOnly: node.clickable };
  }

  return (
    <div className="flex flex-col h-full gap-3">
      {/* Header & Dump CTA */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-white">UI Automator Inspector</div>
          <div className="text-[11px] text-slate-400">
            {uiData
              ? `${uiData.stats.total} nodes · ${uiData.stats.clickable} clickable`
              : 'Capture live app hierarchy to click any button'}
          </div>
        </div>
        <button
          disabled={!isOnline || loadingUi}
          onClick={onDumpUi}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
        >
          <ScanSearch className={`w-3.5 h-3.5 ${loadingUi ? 'animate-spin' : ''}`} />
          {loadingUi ? 'Dumping...' : 'Dump UI'}
        </button>
      </div>

      {uiError && (
        <div className="rounded-xl p-2.5 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
          {uiError}
        </div>
      )}

      {/* Search & Filter Chips */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search text, button label, resource-id..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/40 border border-white/[0.1] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {[
            { id: 'clickable', label: 'Buttons / Inputs' },
            { id: 'labeled', label: 'Has Text' },
            { id: 'scrollable', label: 'Scrollable' },
            { id: 'all', label: 'All Nodes' }
          ].map((chip) => (
            <button
              key={chip.id}
              onClick={() => setFilterMode(chip.id)}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                filterMode === chip.id
                  ? 'bg-indigo-500/25 border-indigo-400/40 text-indigo-200'
                  : 'bg-white/[0.03] border-white/[0.07] text-slate-400 hover:text-white'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Element Card */}
      {selectedNode && (
        <div className="rounded-xl p-3 bg-indigo-500/10 border border-indigo-400/30 space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {selectedNode.text || selectedNode.contentDesc || selectedNode.shortId || selectedNode.shortClass}
              </div>
              <div className="text-[10px] font-mono text-indigo-300 truncate mt-0.5">
                {selectedNode.resourceId || selectedNode.className}
              </div>
            </div>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(selectedNode.resourceId || selectedNode.text || selectedNode.contentDesc || '');
                setCopiedId(true);
                setTimeout(() => setCopiedId(false), 1200);
              }}
              title="Copy selector value"
              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 cursor-pointer"
            >
              {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono text-slate-300">
            <div className="bg-black/30 rounded-lg px-2 py-1">
              Center: {selectedNode.center.x}, {selectedNode.center.y}
            </div>
            <div className="bg-black/30 rounded-lg px-2 py-1 truncate">
              {selectedNode.boundsStr}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => onTapNode(selectedNode)}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              Tap Element
            </button>
            <button
              onClick={() => onLongPressNode(selectedNode)}
              className="py-1.5 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs cursor-pointer"
            >
              Hold
            </button>
            <button
              onClick={() =>
                onAddNodeStepToWorkflow({
                  node: selectedNode,
                  selector: buildSuggestedSelector(selectedNode)
                })
              }
              title="Add Tap Element step to Automation Workflow"
              className="flex items-center gap-1 py-1.5 px-2.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium cursor-pointer"
            >
              <Workflow className="w-3.5 h-3.5" />
              + Flow
            </button>
          </div>

          {/* Tap & Type helper */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!typePayload) return;
              onTapAndType(selectedNode, typePayload);
              setTypePayload('');
            }}
            className="flex gap-1.5 pt-1"
          >
            <input
              type="text"
              value={typePayload}
              onChange={(e) => setTypePayload(e.target.value)}
              placeholder="Tap this element & type text..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={!typePayload}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-cyan-300 text-xs cursor-pointer disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Node List */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
        {!uiData ? (
          <div className="rounded-xl border border-dashed border-white/[0.1] p-5 text-center text-xs text-slate-400">
            Click <strong className="text-cyan-300">Dump UI</strong> above (or enable <strong className="text-slate-200">Inspect UI</strong>) to list every button, icon, text field, and scrollable view on the current app screen.
          </div>
        ) : filteredNodes.length === 0 ? (
          <div className="rounded-xl border border-white/[0.06] p-4 text-center text-xs text-slate-500">
            No UI nodes match your current filter.
          </div>
        ) : (
          filteredNodes.map((node) => {
            const active = selectedNode?.uid === node.uid;
            const title = node.text || node.contentDesc || node.shortId || node.shortClass;
            return (
              <div
                key={node.uid}
                onClick={() => onSelectNode(node)}
                className={`group rounded-xl p-2.5 border transition-all cursor-pointer ${
                  active
                    ? 'bg-indigo-500/15 border-indigo-400/40'
                    : 'bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 ${
                        node.editable
                          ? 'bg-amber-500/15 text-amber-300'
                          : node.clickable
                          ? 'bg-indigo-500/15 text-indigo-300'
                          : node.scrollable
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-slate-700/50 text-slate-400'
                      }`}
                    >
                      {node.shortClass}
                    </span>
                    <span className="text-xs font-medium text-slate-100 truncate">{title}</span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectNode(node);
                      onTapNode(node);
                    }}
                    className="opacity-75 group-hover:opacity-100 px-2 py-0.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500 text-cyan-300 hover:text-slate-950 text-[10px] font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    Tap
                  </button>
                </div>

                {(node.shortId || node.contentDesc) && (
                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
                    <span className="truncate">{node.shortId || node.contentDesc}</span>
                    <span className="shrink-0 text-slate-500">
                      ({node.center.x},{node.center.y})
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
