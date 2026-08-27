import { useState } from "react";
import { AddLarge, TrashCan, Send } from "@carbon/icons-react";
import { useApprovalRequests, useCreateApprovalRequest, usePatchApprovalRequest, useDeleteApprovalRequest } from "../../../hooks/useApprovalRequests";

interface TableEntry {
  id: string;
  path: string;
  owner: string;
  status: "Approved" | "Pending" | "Rejected";
  requestSent?: boolean;
}

const statusStyles: Record<TableEntry["status"], string> = {
  Approved: "text-green-400 bg-green-400/10",
  Pending: "text-yellow-400 bg-yellow-400/10",
  Rejected: "text-red-400 bg-red-400/10",
};

export function SourceApprovalPage({ rrId }: { rrId?: string }) {
  const { data = [] } = useApprovalRequests("source", rrId);
  const tables = data as unknown as TableEntry[];
  const createMutation = useCreateApprovalRequest();
  const patchMutation = usePatchApprovalRequest();
  const deleteMutation = useDeleteApprovalRequest();
  const [inputValue, setInputValue] = useState("");
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestTarget, setRequestTarget] = useState<TableEntry | null>(null);
  const [requestJustification, setRequestJustification] = useState("");

  const addTable = () => {
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    createMutation.mutate({ type: "source", rr_id: rrId, path: trimmed, owner: "Unknown", status: "Pending", requestSent: false });
    setInputValue("");
  };

  const removeTable = (id: string) => {
    deleteMutation.mutate(id);
  };

  const openRequest = (entry: TableEntry) => {
    setRequestTarget(entry);
    setRequestJustification("");
    setShowRequestModal(true);
  };

  const submitRequest = () => {
    if (!requestTarget) return;
    patchMutation.mutate({ id: requestTarget.id, requestSent: true, justification: requestJustification });
    setShowRequestModal(false);
    setRequestTarget(null);
    setRequestJustification("");
  };

  return (
    <div className="flex-1 h-full overflow-y-auto p-8 bg-[#000000]">
      <div>
        {/* Header */}
        <div className="mb-1">
          <h1 className="text-neutral-50 text-2xl font-semibold font-['Lexend:SemiBold',_sans-serif]">
            Source Approval
          </h1>
          <p className="text-neutral-400 text-sm mt-1 font-['Lexend:Regular',_sans-serif]">
            Enter DataBrick Paths
          </p>
        </div>

        {/* Input row */}
        <div className="flex gap-3 mt-6">
          <div className="flex-1 relative">
            <input
              type="text"
              placeholder="table_name"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addTable()}
              className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-4 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-500 outline-none focus:border-neutral-500 transition-colors font-['Lexend:Regular',_sans-serif]"
            />
          </div>
          <button
            onClick={addTable}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white transition-colors font-['Lexend:Regular',_sans-serif] bg-blue-600"
          >
            <AddLarge size={14} />
            Add
          </button>
        </div>

        {/* Table list */}
        <div className="mt-4 flex flex-col gap-2">
          {tables.map((entry) => (
            <div
              key={entry.id}
              className="bg-neutral-900 border border-neutral-800 rounded-xl px-5 py-4 flex items-center justify-between group transition-colors hover:border-neutral-700"
            >
              <div>
                <div className="text-neutral-50 text-sm font-medium font-['Lexend:Regular',_sans-serif]">
                  {entry.path}
                </div>
                <div className="text-neutral-500 text-xs mt-0.5 font-['Lexend:Regular',_sans-serif]">
                  Owner: {entry.owner}
                </div>
              </div>

              <div className="flex items-center gap-3">
                {entry.status !== "Approved" && !entry.requestSent && (
                  <button
                    onClick={() => openRequest(entry)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-neutral-300 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 transition-colors font-['Lexend:Regular',_sans-serif]"
                  >
                    <Send size={12} />
                    Request Approval
                  </button>
                )}
                <span
                  className={`text-xs font-medium px-2.5 py-1 rounded-full font-['Lexend:Regular',_sans-serif] ${statusStyles[entry.status]}`}
                >
                  {entry.status}
                </span>
                <button
                  onClick={() => removeTable(entry.id)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity text-neutral-600 hover:text-red-400"
                >
                  <TrashCan size={14} />
                </button>
              </div>
            </div>
          ))}

          {tables.length === 0 && (
            <div className="text-neutral-600 text-sm text-center py-12 font-['Lexend:Regular',_sans-serif]">
              No tables added yet.
            </div>
          )}
        </div>
      </div>

      {/* Request Approval Modal */}
      {showRequestModal && requestTarget && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-neutral-900 border border-neutral-700 rounded-2xl p-6 w-full max-w-md mx-4">
            <h2 className="text-neutral-50 text-lg font-semibold mb-1 font-['Lexend:SemiBold',_sans-serif]">
              Request Approval
            </h2>
            <p className="text-neutral-400 text-sm mb-4 font-['Lexend:Regular',_sans-serif]">
              Submit an approval request for:
            </p>
            <div className="bg-neutral-800 rounded-lg px-4 py-3 mb-4">
              <div className="text-neutral-50 text-sm font-['Lexend:Regular',_sans-serif]">
                {requestTarget.path}
              </div>
              <div className="text-neutral-500 text-xs mt-0.5 font-['Lexend:Regular',_sans-serif]">
                Owner: {requestTarget.owner}
              </div>
            </div>
            <div className="mb-6">
              <label className="block text-neutral-400 text-xs mb-1.5 font-['Lexend:Regular',_sans-serif]">
                Why do you need access to this database?
              </label>
              <textarea
                value={requestJustification}
                onChange={(e) => setRequestJustification(e.target.value)}
                placeholder="Describe the use case and why this data is required for your pipeline…"
                rows={3}
                className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors resize-none font-['Lexend:Regular',_sans-serif]"
              />
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowRequestModal(false)}
                className="px-4 py-2 rounded-lg text-sm text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 transition-colors font-['Lexend:Regular',_sans-serif]"
              >
                Cancel
              </button>
              <button
                onClick={submitRequest}
                disabled={!requestJustification.trim()}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors font-['Lexend:Regular',_sans-serif] bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send size={14} />
                Submit Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
