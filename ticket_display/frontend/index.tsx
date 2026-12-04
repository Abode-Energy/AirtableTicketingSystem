import {CellRenderer, expandRecord, initializeBlock, useBase, useRecords} from '@airtable/blocks/interface/ui';
import {useEffect, useRef, useState} from 'react';
import './style.css';

const ASSIGNEE_FIELD_NAME = 'Assigned To';
const NOTES_FIELD_NAME = 'Notes';
const ATTACHMENTS_FIELD_NAME = 'Attachments';
const DRAFT_FIELD_NAME = 'Draft';

// Widths and breakpoints that decide which columns stay visible as the page narrows.
const COLUMN_CLASSES: Record<string, string> = {
    'Ticket ID': 'w-24 sm:w-28',
    'Issue': '',
    'Submitted By': 'hidden sm:table-cell w-40',
    'Priority': 'w-24',
    'Status': 'w-28',
    'Response': 'hidden md:table-cell w-48',
    'Assigned To': 'hidden md:table-cell w-36',
    'Date Submitted': 'hidden lg:table-cell w-32',
    'Days Open': 'hidden sm:table-cell w-24',
};

function getCellText(record: any, fieldName: string) {
    const value = record.getCellValue(fieldName);
    return typeof value === 'string' ? value : value?.name || '';
}

function getAssigneeValue(record: any, fieldName: string) {
    const value = record.getCellValue(fieldName);
    if (!value) return null;
    return Array.isArray(value) ? value[0] || null : value;
}

function getAssigneeLabel(record: any, fieldName: string) {
    const value = getAssigneeValue(record, fieldName);
    return value?.name || value?.email || (typeof value === 'string' ? value : 'Unassigned');
}

function getAssigneeField(table: any) {
    return table.fields.some((field: any) => field.name === ASSIGNEE_FIELD_NAME) ? ASSIGNEE_FIELD_NAME : undefined;
}

function getFieldUpdateValue(table: any, fieldName: string, value: string | null) {
    const field = table.fields.find((candidate: any) => candidate.name === fieldName);
    if (!field || value === null) return value;
    const fieldType = field.config?.type;
    if (fieldType === 'singleSelect' || fieldType === 'multipleSelects') return {name: value};
    if (fieldType === 'singleCollaborator' || fieldType === 'multipleCollaborators') {
        return fieldType === 'multipleCollaborators' ? [{id: value}] : {id: value};
    }
    return value;
}

function hasField(table: any, fieldName: string) {
    return table.fields.some((field: any) => field.name === fieldName);
}

function getAttachments(record: any, fieldName: string): any[] {
    if (!hasField(record.parentTable, fieldName)) return [];
    const value = record.getCellValue(fieldName);
    return Array.isArray(value) ? value : [];
}

function formatFileSize(bytes?: number) {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Queued messages have no Sent At yet, so order them by when the record was created.
function getMessageTime(message: any): Date {
    const sentAt = message.getCellValue('Sent At') as string | undefined;
    return sentAt ? new Date(sentAt) : message.createdTime;
}

// Long text and AI fields: AI fields come back as {state, value}, plain long text as a string.
function getLongText(record: any, fieldName: string): string {
    if (!hasField(record.parentTable, fieldName)) return '';
    const value = record.getCellValue(fieldName) as any;
    if (typeof value === 'string') return value;
    if (value && typeof value.value === 'string') return value.value;
    return '';
}

// Submitted time = when the ticket row was created. The Date Submitted field is date-only, so it has no time.
function getTicketDate(ticket: any): Date {
    return ticket.createdTime;
}

function getSubmittedBy(ticket: any): string {
    if (!hasField(ticket.parentTable, 'Submitted By')) return '';
    const value = ticket.getCellValue('Submitted By') as any;
    if (Array.isArray(value)) return value.map((v: any) => v?.name || v?.email || String(v)).join(', ');
    return typeof value === 'string' ? value : value?.name || value?.email || '';
}

// Ticket headline = Headline (Full Email) of the oldest message that has one. No new field needed.
function getTicketHeadlines(messages: any[]): Record<string, string> {
    const oldest: Record<string, {at: number; text: string}> = {};
    for (const message of messages) {
        const text = getLongText(message, 'Headline (Full Email)').trim();
        if (!text) continue;
        const at = getMessageTime(message).getTime();
        for (const ticketId of getTicketIds(message)) {
            if (!oldest[ticketId] || at < oldest[ticketId].at) oldest[ticketId] = {at, text};
        }
    }
    return Object.fromEntries(Object.entries(oldest).map(([id, v]) => [id, v.text]));
}

// Lowercased text of every message on each ticket (from, subject, body) so search can match inside threads.
function getTicketMessageText(messages: any[]): Record<string, string> {
    const text: Record<string, string> = {};
    for (const message of messages) {
        const parts = ['From', 'To', 'Subject', 'Message Body']
            .map(name => String(message.getCellValue(name) || ''))
            .join(' ')
            .toLowerCase();
        for (const ticketId of getTicketIds(message)) {
            text[ticketId] = (text[ticketId] || '') + ' ' + parts;
        }
    }
    return text;
}

function isQueued(message: any) {
    return getCellText(message, 'Direction') === 'Outbound' && !message.getCellValue('Sent At') && !isDraft(message);
}

function isDraft(message: any) {
    return hasField(message.parentTable, DRAFT_FIELD_NAME) && message.getCellValue(DRAFT_FIELD_NAME) === true;
}

function AttachmentList({attachments, preview = false}: {attachments: any[]; preview?: boolean}) {
    if (attachments.length === 0) return null;
    return (
        <div className="flex flex-wrap gap-2 mt-3">
            {attachments.map(attachment => {
                const thumbnail = attachment.thumbnails?.small?.url;
                const isImage = typeof attachment.type === 'string' && attachment.type.startsWith('image/');
                const previewUrl = attachment.thumbnails?.large?.url || attachment.thumbnails?.full?.url
                    || (isImage ? attachment.url : undefined);
                if (preview && previewUrl) {
                    return (
                        <a
                            key={attachment.id || attachment.url}
                            href={attachment.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open full size"
                            className="block max-w-full border border-gray-300 dark:border-gray-600 rounded overflow-hidden bg-white dark:bg-gray-800 hover:border-blue-500"
                        >
                            <img src={previewUrl} alt={attachment.filename || 'Attachment'} className="max-h-64 max-w-full object-contain" />
                            <span className="block px-2 py-1 text-xs text-blue-700 dark:text-blue-300 truncate">
                                {attachment.filename || 'Attachment'} {attachment.size ? `· ${formatFileSize(attachment.size)}` : ''}
                            </span>
                        </a>
                    );
                }
                return (
                    <a
                        key={attachment.id || attachment.url}
                        href={attachment.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 max-w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-sm text-blue-700 dark:text-blue-300 hover:border-blue-500"
                    >
                        {isImage && thumbnail ? (
                            <img src={thumbnail} alt="" className="w-8 h-8 object-cover rounded" />
                        ) : (
                            <span aria-hidden="true">📎</span>
                        )}
                        <span className="truncate [overflow-wrap:anywhere]">{attachment.filename || 'Attachment'}</span>
                        {attachment.size ? <span className="text-xs text-gray-500 dark:text-gray-400">{formatFileSize(attachment.size)}</span> : null}
                    </a>
                );
            })}
        </div>
    );
}

type ResponseState = 'needs' | 'waiting';
type ResponseInfo = {state: ResponseState; since: Date};

const RESPONSE_LABELS: Record<ResponseState, string> = {
    needs: 'Needs Response',
    waiting: 'Waiting on Customer',
};

function getTicketIds(message: any): string[] {
    const linked = message.getCellValue('Ticket') as any;
    if (!linked) return [];
    return (Array.isArray(linked) ? linked : [linked]).map((t: any) => (typeof t === 'string' ? t : t.id));
}

// Latest message decides: inbound = we owe a reply, outbound = we're waiting on them.
function getResponseStates(tickets: any[], messages: any[]): Record<string, ResponseInfo> {
    const latest: Record<string, {direction: string; at: Date}> = {};
    for (const message of messages) {
        if (isDraft(message)) continue;
        const sentAt = message.getCellValue('Sent At') as string | undefined;
        const at = sentAt ? new Date(sentAt) : message.createdTime;
        const direction = getCellText(message, 'Direction');
        for (const ticketId of getTicketIds(message)) {
            if (!latest[ticketId] || at.getTime() >= latest[ticketId].at.getTime()) latest[ticketId] = {direction, at};
        }
    }
    const states: Record<string, ResponseInfo> = {};
    for (const ticket of tickets) {
        const status = getCellText(ticket, 'Status');
        if (status === 'Closed' || status === 'Resolved') continue;
        const last = latest[ticket.id];
        if (!last) continue;
        states[ticket.id] = {state: last.direction === 'Outbound' ? 'waiting' : 'needs', since: last.at};
    }
    return states;
}

function daysSince(date: Date) {
    return Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
}

function ResponseBadge({info}: {info?: ResponseInfo}) {
    if (!info) return <span className="text-gray-400">—</span>;
    const colors = info.state === 'needs'
        ? 'bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200'
        : 'bg-sky-100 dark:bg-sky-900 text-sky-800 dark:text-sky-200';
    const days = daysSince(info.since);
    return (
        <span className={`px-2 py-1 text-xs font-semibold rounded-full whitespace-nowrap ${colors}`}>
            {RESPONSE_LABELS[info.state]}{days > 0 ? ` · ${days}d` : ''}
        </span>
    );
}

function TicketingBlock() {
    const base = useBase();
    const ticketsTable = base.getTableById('tblbjyjJhP4i5TGcG');
    const messagesTable = base.getTableById('tblXGQ1bZzmBqdyKt');

    // Log all fields from both tables
    console.log('TICKETS table fields:', ticketsTable.fields.map(f => f.name));
    console.log('MESSAGES table fields:', messagesTable.fields.map(f => f.name));

    const tickets = useRecords(ticketsTable);
    const messages = useRecords(messagesTable);
    const assigneeFieldObject = ticketsTable.fields.find((field: any) => field.name === ASSIGNEE_FIELD_NAME);
    const collaborators = (assigneeFieldObject?.config?.options as any)?.choices || [];

    const issueTypeField = ticketsTable.fields.find((field: any) => field.name === 'Issue Type');
    const issueTypeOptions: string[] = ((issueTypeField?.config?.options as any)?.choices || []).map((choice: any) => choice.name);

    const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
    const assigneeField = getAssigneeField(ticketsTable);
    const notesField = ticketsTable.fields.some((field: any) => field.name === NOTES_FIELD_NAME)
        ? NOTES_FIELD_NAME
        : undefined;

    const updateTicket = async (ticketId: string, fieldName: string, value: string | null) => {
        await ticketsTable.updateRecordAsync(ticketId, {
            [fieldName]: getFieldUpdateValue(ticketsTable, fieldName, value),
        });
    };

    const selectedTicket = selectedTicketId ? tickets.find(t => t.id === selectedTicketId) : null;
    const responseStates = getResponseStates(tickets, messages);
    const headlines = getTicketHeadlines(messages);
    const messageText = getTicketMessageText(messages);

    const linkedMessages = selectedTicket
        ? messages
            .filter(m => {
                const linkedTickets = m.getCellValue('Ticket') as any;
                if (!linkedTickets) return false;
                if (Array.isArray(linkedTickets)) {
                    return linkedTickets.some(t => t.id === selectedTicket.id || t === selectedTicket.id);
                }
                return linkedTickets.id === selectedTicket.id || linkedTickets === selectedTicket.id;
            })
            .sort((a, b) => getMessageTime(a).getTime() - getMessageTime(b).getTime())
        : [];
    const ticketMessages = linkedMessages.filter(m => !isDraft(m));
    const draftMessage = linkedMessages.find(m => isDraft(m));

    return (
        <div className="h-screen bg-gray-50 dark:bg-gray-900 flex flex-col">
            {selectedTicket ? (
                <TicketDetail
                    ticket={selectedTicket}
                    messages={ticketMessages}
                    draftMessage={draftMessage}
                    onBack={() => setSelectedTicketId(null)}
                    messagesTable={messagesTable}
                    ticketsTable={ticketsTable}
                    responseInfo={responseStates[selectedTicket.id]}
                    tickets={tickets}
                    assigneeField={assigneeField}
                    notesField={notesField}
                    collaborators={collaborators}
                    issueTypeOptions={issueTypeOptions}
                    onUpdateTicket={updateTicket}
                />
            ) : (
                <Dashboard tickets={tickets} onSelectTicket={setSelectedTicketId} assigneeField={assigneeField} collaborators={collaborators} responseStates={responseStates} headlines={headlines} messageText={messageText} />
            )}
        </div>
    );
}

function Dashboard({tickets, onSelectTicket, assigneeField, collaborators, responseStates, headlines, messageText}: {
    tickets: any[];
    onSelectTicket: (id: string) => void;
    assigneeField?: string;
    collaborators: any[];
    responseStates: Record<string, ResponseInfo>;
    headlines: Record<string, string>;
    messageText: Record<string, string>;
}) {
    const [search, setSearch] = useState('');
    const [responseFilter, setResponseFilter] = useState('all');
    const [assigneeFilter, setAssigneeFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('active');
    const [priorityFilter, setPriorityFilter] = useState('all');
    const [sortField, setSortField] = useState('Date Submitted');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
    const getStatus = (t: any) => {
        const val = t.getCellValue('Status');
        return typeof val === 'string' ? val : val?.name || '';
    };

    const getPriority = (t: any) => {
        const val = t.getCellValue('Priority');
        return typeof val === 'string' ? val : val?.name || '';
    };

    const assignees = collaborators.map(collaborator => [collaborator.id, collaborator.name || collaborator.email] as [string, string]);
    const searchTerms = search.toLowerCase().split(/\s+/).filter(Boolean);
    const filteredTickets = tickets.filter(ticket => {
        if (searchTerms.length > 0) {
            const haystack = [
                String(ticket.getCellValue('Ticket ID') || ''),
                headlines[ticket.id] || '',
                String(ticket.getCellValue('Issue Description') || ''),
                getSubmittedBy(ticket),
                assigneeField ? getAssigneeLabel(ticket, assigneeField) : '',
                messageText[ticket.id] || '',
            ].join(' ').toLowerCase();
            if (!searchTerms.every(term => haystack.includes(term))) return false;
        }
        const status = getStatus(ticket);
        if (statusFilter === 'active' && status === 'Closed') return false;
        if (statusFilter !== 'active' && statusFilter !== 'all' && status !== statusFilter) return false;
        if (priorityFilter !== 'all' && getPriority(ticket) !== priorityFilter) return false;
        if (responseFilter !== 'all' && responseStates[ticket.id]?.state !== responseFilter) return false;
        if (assigneeFilter === 'all') return true;
        const value = assigneeField ? getAssigneeValue(ticket, assigneeField) : null;
        return assigneeFilter === 'unassigned' ? !value : value?.id === assigneeFilter;
    });

    const visibleTickets = [...filteredTickets].sort((firstTicket, secondTicket) => {
        let firstValue: string | number = '';
        let secondValue: string | number = '';
        if (sortField === 'Days Open') {
            firstValue = Number(firstTicket.getCellValue('Days Open') || 0);
            secondValue = Number(secondTicket.getCellValue('Days Open') || 0);
        } else if (sortField === 'Status') {
            const statusOrder: Record<string, number> = {
                New: 1,
                Open: 2,
                'In Progress': 3,
                Resolved: 4,
                Closed: 5,
            };
            firstValue = statusOrder[getStatus(firstTicket)] || 99;
            secondValue = statusOrder[getStatus(secondTicket)] || 99;
        } else if (sortField === 'Response') {
            const responseOrder = {needs: 1, waiting: 2};
            firstValue = responseOrder[responseStates[firstTicket.id]?.state as ResponseState] || 99;
            secondValue = responseOrder[responseStates[secondTicket.id]?.state as ResponseState] || 99;
        } else if (sortField === 'Priority') {
            const priorityOrder: Record<string, number> = {Urgent: 1, High: 2, Medium: 3, Low: 4};
            firstValue = priorityOrder[getPriority(firstTicket)] || 99;
            secondValue = priorityOrder[getPriority(secondTicket)] || 99;
        } else if (sortField === 'Submitted By') {
            firstValue = getSubmittedBy(firstTicket);
            secondValue = getSubmittedBy(secondTicket);
        } else if (sortField === 'Date Submitted') {
            firstValue = getTicketDate(firstTicket).getTime();
            secondValue = getTicketDate(secondTicket).getTime();
        } else if (sortField === 'Assigned To') {
            firstValue = assigneeField ? getAssigneeLabel(firstTicket, assigneeField) : '';
            secondValue = assigneeField ? getAssigneeLabel(secondTicket, assigneeField) : '';
        } else if (sortField === 'Issue') {
            firstValue = headlines[firstTicket.id] || String(firstTicket.getCellValue('Issue Description') || '');
            secondValue = headlines[secondTicket.id] || String(secondTicket.getCellValue('Issue Description') || '');
        } else {
            firstValue = String(firstTicket.getCellValue('Ticket ID') || firstTicket.id);
            secondValue = String(secondTicket.getCellValue('Ticket ID') || secondTicket.id);
        }
        const comparison = typeof firstValue === 'number' && typeof secondValue === 'number'
            ? firstValue - secondValue
            : String(firstValue).localeCompare(String(secondValue));
        return sortDirection === 'asc' ? comparison : -comparison;
    });

    const handleSort = (field: string) => {
        if (sortField === field) {
            setSortDirection(currentDirection => currentDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortDirection('asc');
        }
    };

    const sortIndicator = (field: string) => sortField === field ? (sortDirection === 'asc' ? ' ↑' : ' ↓') : '';

    // New tickets get their own section on top; everything else (Open, In Progress, Resolved, Closed) follows.
    const newTickets = visibleTickets.filter(t => getStatus(t) === 'New');
    const otherTickets = visibleTickets.filter(t => getStatus(t) !== 'New');

    const stats = {
        total: visibleTickets.length,
        open: visibleTickets.filter(t => getStatus(t) === 'Open').length,
        inProgress: visibleTickets.filter(t => getStatus(t) === 'In Progress').length,
        resolved: visibleTickets.filter(t => getStatus(t) === 'Resolved').length,
        urgent: visibleTickets.filter(t => getPriority(t) === 'Urgent').length,
        needsResponse: visibleTickets.filter(t => responseStates[t.id]?.state === 'needs').length,
        waiting: visibleTickets.filter(t => responseStates[t.id]?.state === 'waiting').length,
    };

    return (
        <div className="flex-1 overflow-auto">
            <div className="p-3 sm:p-6">
                <h1 className="text-3xl font-bold mb-6 text-gray-900 dark:text-white">Support Tickets</h1>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4 mb-8">
                    <StatCard label="Total" value={stats.total} />
                    <StatCard label="Needs Response" value={stats.needsResponse} color="red" />
                    <StatCard label="Waiting" value={stats.waiting} color="blue" />
                    <StatCard label="Open" value={stats.open} color="blue" />
                    <StatCard label="In Progress" value={stats.inProgress} color="yellow" />
                    <StatCard label="Resolved" value={stats.resolved} color="green" />
                    <StatCard label="Urgent" value={stats.urgent} color="red" />
                </div>

                <div className="flex items-center gap-2 mb-4">
                    <input
                        type="search"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Search tickets: ID, sender, subject, message text…"
                        aria-label="Search tickets"
                        className="w-full max-w-xl px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
                    />
                    {search && (
                        <button type="button" onClick={() => setSearch('')} className="text-sm text-blue-700 dark:text-blue-300 hover:underline">
                            Clear
                        </button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-3 mb-6">
                    <label htmlFor="status-filter" className="text-sm font-medium text-gray-700 dark:text-gray-300">Status</label>
                    <select
                        id="status-filter"
                        value={statusFilter}
                        onChange={e => setStatusFilter(e.target.value)}
                        className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
                    >
                        <option value="active">Hide Closed</option>
                        <option value="all">All statuses</option>
                        <option value="New">New</option>
                        <option value="Open">Open</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Closed">Closed</option>
                    </select>

                    <label htmlFor="priority-filter" className="text-sm font-medium text-gray-700 dark:text-gray-300">Priority</label>
                    <select
                        id="priority-filter"
                        value={priorityFilter}
                        onChange={e => setPriorityFilter(e.target.value)}
                        className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
                    >
                        <option value="all">All priorities</option>
                        <option value="Urgent">Urgent</option>
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                    </select>

                    <label htmlFor="response-filter" className="text-sm font-medium text-gray-700 dark:text-gray-300">Response</label>
                    <select
                        id="response-filter"
                        value={responseFilter}
                        onChange={e => setResponseFilter(e.target.value)}
                        className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
                    >
                        <option value="all">All</option>
                        <option value="needs">Needs Response</option>
                        <option value="waiting">Waiting on Customer</option>
                    </select>

                    {assigneeField ? (
                        <>
                            <label htmlFor="assignee-filter" className="text-sm font-medium text-gray-700 dark:text-gray-300">Assigned To</label>
                            <select
                                id="assignee-filter"
                                value={assigneeFilter}
                                onChange={e => setAssigneeFilter(e.target.value)}
                                className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
                            >
                                <option value="all">Everyone</option>
                                <option value="unassigned">Unassigned</option>
                                {assignees.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                            </select>
                        </>
                    ) : (
                        <span className="text-sm text-amber-700 dark:text-amber-300">Add an Assigned To collaborator field to filter ownership.</span>
                    )}
                </div>

                {visibleTickets.length === 0 && (
                    <p className="text-sm text-gray-600 dark:text-gray-400">No tickets match these filters.</p>
                )}
                {visibleTickets.length > 0 && [
                    {title: 'New', emptyText: 'No new tickets.', list: newTickets},
                    {title: 'Open and beyond', emptyText: 'No open tickets.', list: otherTickets},
                ].map(section => (
                <section key={section.title} className="mb-8">
                    <h2 className="text-xl font-semibold mb-3 text-gray-900 dark:text-white">
                        {section.title} <span className="text-sm font-normal text-gray-500 dark:text-gray-400">({section.list.length})</span>
                    </h2>
                    {section.list.length === 0 ? (
                        <p className="text-sm text-gray-600 dark:text-gray-400">{section.emptyText}</p>
                    ) : (
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
                    <table className="w-full table-fixed">
                        <thead className="bg-gray-100 dark:bg-gray-700">
                            <tr>
                                {['Ticket ID', 'Issue', 'Submitted By', 'Priority', 'Status', 'Response', 'Assigned To', 'Date Submitted', 'Days Open'].map(column => (
                                    <th key={column} className={`px-2 sm:px-4 lg:px-6 py-3 text-left text-sm font-semibold text-gray-900 dark:text-white ${COLUMN_CLASSES[column]}`}>
                                        <button type="button" onClick={() => handleSort(column)} className="hover:text-blue-600 dark:hover:text-blue-400">
                                            {column}{sortIndicator(column)}
                                        </button>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                            {section.list.map(ticket => (
                                <tr
                                    key={ticket.id}
                                    onClick={() => onSelectTicket(ticket.id)}
                                    className="hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer"
                                >
                                    <td className={`px-2 sm:px-4 lg:px-6 py-3 text-sm font-medium text-blue-600 dark:text-blue-400 truncate ${COLUMN_CLASSES['Ticket ID']}`}>
                                        {(ticket.getCellValue('Ticket ID') as string) || ticket.id}
                                    </td>
                                    <td className="px-2 sm:px-4 lg:px-6 py-3 text-sm text-gray-900 dark:text-gray-100 truncate">
                                        {headlines[ticket.id] || String(ticket.getCellValue('Issue Description') || 'No description').split('\n')[0]}
                                    </td>
                                    <td className={`px-2 sm:px-4 lg:px-6 py-3 text-sm text-gray-900 dark:text-gray-100 truncate ${COLUMN_CLASSES['Submitted By']}`}>
                                        {getSubmittedBy(ticket) || '—'}
                                    </td>
                                    <td className={`px-2 sm:px-4 lg:px-6 py-3 text-sm ${COLUMN_CLASSES['Priority']}`}>
                                        {getPriority(ticket) ? <PriorityBadge priority={getPriority(ticket)} /> : <span className="text-gray-400">—</span>}
                                    </td>
                                    <td className={`px-2 sm:px-4 lg:px-6 py-3 text-sm ${COLUMN_CLASSES['Status']}`}>
                                        <StatusBadge status={getStatus(ticket)} />
                                    </td>
                                    <td className={`px-2 sm:px-4 lg:px-6 py-3 text-sm ${COLUMN_CLASSES['Response']}`}>
                                        <ResponseBadge info={responseStates[ticket.id]} />
                                    </td>
                                    <td className={`px-2 sm:px-4 lg:px-6 py-3 text-sm text-gray-900 dark:text-gray-100 truncate ${COLUMN_CLASSES['Assigned To']}`}>
                                        {assigneeField ? getAssigneeLabel(ticket, assigneeField) : '—'}
                                    </td>
                                    <td className={`px-2 sm:px-4 lg:px-6 py-3 text-sm text-gray-900 dark:text-gray-100 ${COLUMN_CLASSES['Date Submitted']}`}>
                                        {getTicketDate(ticket).toLocaleDateString()}
                                    </td>
                                    <td className={`px-2 sm:px-4 lg:px-6 py-3 text-sm text-gray-900 dark:text-gray-100 ${COLUMN_CLASSES['Days Open']}`}>
                                        {(ticket.getCellValue('Days Open') as number) || 0}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                    )}
                </section>
                ))}
            </div>
        </div>
    );
}

function TicketDetail({ticket, messages, draftMessage, onBack, messagesTable, ticketsTable, responseInfo, assigneeField, notesField, collaborators, issueTypeOptions, onUpdateTicket}: any) {
    const [replyBody, setReplyBody] = useState('');
    const [replyTo, setReplyTo] = useState<string[]>([]);
    const [replyToInput, setReplyToInput] = useState('');
    const [replyCc, setReplyCc] = useState<string[]>([]);
    const [replyCcInput, setReplyCcInput] = useState('');
    const [replyBcc, setReplyBcc] = useState<string[]>([]);
    const [replyBccInput, setReplyBccInput] = useState('');
    const hasBccField = messagesTable.fields.some((field: any) => field.name === 'BCC');
    const ticketHasAttachments = hasField(ticketsTable, ATTACHMENTS_FIELD_NAME);
    const messageHasAttachments = hasField(messagesTable, ATTACHMENTS_FIELD_NAME);
    const notesFieldObject = notesField ? ticketsTable.fields.find((field: any) => field.name === notesField) : undefined;
    const canAttachToReply =messageHasAttachments && hasField(messagesTable, DRAFT_FIELD_NAME);
    const [expandAll, setExpandAll] = useState(false);
    const [pendingExpandId, setPendingExpandId] = useState<string | null>(null);
    const creatingDraftRef = useRef(false);
    const [draftBusy, setDraftBusy] = useState(false);
    const [draftError, setDraftError] = useState('');
    const [draftSaveState, setDraftSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

    const firstMessageSubject = messages.length > 0
        ? String(messages[0].getCellValue('Subject') || '')
        : String(ticket.getCellValue('Issue Description') || '').substring(0, 50);

    const defaultSubject = `Re: ${firstMessageSubject}`;
    const [replySubject, setReplySubject] = useState(defaultSubject);
    const [sending, setSending] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    const assignees: [string, string][] = collaborators.map((collaborator: any) => [collaborator.id, collaborator.name || collaborator.email] as [string, string]);

    const updateField = async (fieldName: string, value: string | null) => {
        setSaving(true);
        setSaveError('');
        try {
            await onUpdateTicket(ticket.id, fieldName, value);
        } catch (error) {
            console.error(`Failed to update ${fieldName}:`, error);
            const reason = error instanceof Error && error.message ? ` ${error.message}` : '';
            setSaveError(`Could not update ${fieldName}.${reason}`);
        } finally {
            setSaving(false);
        }
    };

    const addEmail = (email: string, kind: 'to' | 'cc' | 'bcc' = 'to') => {
        if (!email.trim()) return;
        if (kind === 'cc') {
            if (!replyCc.includes(email)) setReplyCc([...replyCc, email]);
            setReplyCcInput('');
        } else if (kind === 'bcc') {
            if (!replyBcc.includes(email)) setReplyBcc([...replyBcc, email]);
            setReplyBccInput('');
        } else {
            if (!replyTo.includes(email)) setReplyTo([...replyTo, email]);
            setReplyToInput('');
        }
    };

    const removeEmail = (email: string, kind: 'to' | 'cc' | 'bcc' = 'to') => {
        if (kind === 'cc') {
            setReplyCc(replyCc.filter(e => e !== email));
        } else if (kind === 'bcc') {
            setReplyBcc(replyBcc.filter(e => e !== email));
        } else {
            setReplyTo(replyTo.filter(e => e !== email));
        }
    };

    const getStatus = (t: any) => {
        return getCellText(t, 'Status');
    };

    const getPriority = (t: any) => {
        return getCellText(t, 'Priority');
    };

    // Open the draft once Airtable has synced the record we just created.
    useEffect(() => {
        if (!pendingExpandId) return;
        if (draftMessage) {
            setPendingExpandId(null);
            if (draftMessage.id === pendingExpandId) expandRecord(draftMessage);
            return;
        }
        // Give up waiting after a while so the button doesn't stay locked.
        const timer = setTimeout(() => {
            setPendingExpandId(null);
            setDraftError('The draft was saved but has not shown up yet. Reload the block and check Messages for a Draft record.');
        }, 8000);
        return () => clearTimeout(timer);
    }, [pendingExpandId, draftMessage]);

    // Restore a saved draft into the composer when the ticket is reopened.
    useEffect(() => {
        if (!draftMessage) return;
        const splitEmails = (value: unknown) => String(value || '').split(',').map(e => e.trim()).filter(Boolean);
        setReplyTo(splitEmails(draftMessage.getCellValue('To')));
        setReplyCc(splitEmails(draftMessage.getCellValue('CC')));
        setReplyBcc(splitEmails(draftMessage.getCellValue('BCC')));
        setReplyBody(String(draftMessage.getCellValue('Message Body') || ''));
        const subject = String(draftMessage.getCellValue('Subject') || '');
        if (subject) setReplySubject(subject);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [draftMessage?.id]);

    // Autosave edits into the draft record shortly after typing stops.
    // Only runs while a draft exists, so it never creates stray drafts.
    useEffect(() => {
        if (!draftMessage || sending) return;
        const draftId = draftMessage.id;
        const timer = setTimeout(async () => {
            const current = {
                'To': replyTo.join(', '),
                'CC': replyCc.join(', '),
                ...(hasBccField ? {'BCC': replyBcc.join(', ')} : {}),
                'Subject': replySubject,
                'Message Body': replyBody,
            };
            const unchanged = Object.entries(current).every(([name, value]) => String(draftMessage.getCellValue(name) || '') === value);
            if (unchanged) return;
            setDraftSaveState('saving');
            try {
                await messagesTable.updateRecordAsync(draftId, current);
                setDraftSaveState('saved');
            } catch (error) {
                console.error('Failed to autosave draft:', error);
                setDraftSaveState('error');
            }
        }, 1000);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [replyTo, replyCc, replyBcc, replySubject, replyBody, draftMessage?.id, sending]);

    const buildReplyFields = () => ({
        'Ticket': [{id: ticket.id}],
        'From': 'support@example.com',
        'To': replyTo.join(', '),
        'CC': replyCc.join(', '),
        ...(hasBccField ? {'BCC': replyBcc.join(', ')} : {}),
        'Subject': replySubject,
        'Message Body': replyBody,
        'Direction': {name: 'Outbound'},
    });

    // Attachments live on the Messages record, so the reply is saved as a draft first.
    // The email automation should skip records where Draft is checked.
    const attachFilesToReply = async () => {
        if (draftMessage) {
            expandRecord(draftMessage);
            return;
        }
        // A draft may already be created but not synced back yet; never create a second one.
        if (creatingDraftRef.current || pendingExpandId) return;
        creatingDraftRef.current = true;
        setDraftBusy(true);
        setDraftError('');
        try {
            const id = await messagesTable.createRecordAsync({...buildReplyFields(), [DRAFT_FIELD_NAME]: true});
            setPendingExpandId(id);
        } catch (error) {
            console.error('Failed to save draft:', error);
            setDraftError('Could not save a draft to attach files to.');
        } finally {
            creatingDraftRef.current = false;
            setDraftBusy(false);
        }
    };

    const discardDraft = async () => {
        if (!draftMessage) return;
        setDraftBusy(true);
        setDraftError('');
        try {
            await messagesTable.deleteRecordAsync(draftMessage.id);
        } catch (error) {
            console.error('Failed to discard draft:', error);
            setDraftError('Could not discard the draft.');
        } finally {
            setDraftBusy(false);
        }
    };

    const handleReply = async () => {
        if (!replyBody.trim() || replyTo.length === 0) return;

        setSending(true);
        try {
            // Sent At is left empty on purpose: n8n fills it in once the email has actually gone out.
            if (draftMessage) {
                await messagesTable.updateRecordAsync(draftMessage.id, {
                    ...buildReplyFields(),
                    [DRAFT_FIELD_NAME]: false,
                });
            } else {
                await messagesTable.createRecordAsync(buildReplyFields());
            }
            setReplyBody('');
            setReplyTo([]);
            setReplyCc([]);
            setReplyBcc([]);
            setReplySubject(defaultSubject);
        } catch (error) {
            console.error('Failed to send reply:', error);
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="flex-1 overflow-auto">
            <div className="p-6">
                <button
                    onClick={onBack}
                    className="mb-4 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded"
                >
                    ← Back
                </button>

                <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 mb-6">
                    <div className="flex justify-between items-start mb-4">
                        <div>
                            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                                {String(ticket.getCellValue('Ticket ID') || ticket.id)}
                            </h2>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {responseInfo && <ResponseBadge info={responseInfo} />}
                            <StatusBadge status={getStatus(ticket)} />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
                        <div>
                            <p className="text-sm text-gray-600 dark:text-gray-400">Submitted By</p>
                            <p className="font-semibold text-gray-900 dark:text-white [overflow-wrap:anywhere]">{getSubmittedBy(ticket) || '—'}</p>
                        </div>
                        <div>
                            <p className="text-sm text-gray-600 dark:text-gray-400">Date Submitted</p>
                            <p className="font-semibold text-gray-900 dark:text-white">{getTicketDate(ticket).toLocaleString()}</p>
                        </div>
                        <div>
                            <p className="text-sm text-gray-600 dark:text-gray-400">Days Open</p>
                            <p className="font-semibold text-gray-900 dark:text-white">{Number(ticket.getCellValue('Days Open') || 0)}</p>
                        </div>
                        <div>
                            <p className="text-sm text-gray-600 dark:text-gray-400">Messages</p>
                            <p className="font-semibold text-gray-900 dark:text-white">{messages.length}</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
                        <EditableSelect label="Status" value={getStatus(ticket)} options={['New', 'Open', 'In Progress', 'Resolved', 'Closed']} disabled={saving} onChange={value => updateField('Status', value)} />
                        <EditableSelect label="Priority" value={getPriority(ticket)} options={['Low', 'Medium', 'High', 'Urgent']} disabled={saving} onChange={value => updateField('Priority', value)} />
                        {issueTypeOptions.length > 0 && <EditableSelect label="Issue Type" value={getCellText(ticket, 'Issue Type')} options={issueTypeOptions} disabled={saving} onChange={value => updateField('Issue Type', value)} />}
                        {assigneeField && <EditableSelect
                            label="Assigned To"
                            value={getAssigneeValue(ticket, assigneeField)?.id || ''}
                            options={assignees.map(([id]) => id)}
                            optionLabels={Object.fromEntries(assignees)}
                            disabled={saving}
                            onChange={value => updateField(assigneeField, value || null)}
                        />}
                    </div>
                    {saveError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{saveError}</p>}

                    <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-700 space-y-4">
                        <EditableTextArea
                            label="Issue Description"
                            fieldName="Issue Description"
                            value={String(ticket.getCellValue('Issue Description') || '')}
                            disabled={saving}
                            clickToEdit
                            onSave={updateField}
                        />
                        {notesField && notesFieldObject?.config?.type === 'multipleRecordLinks' ? (
                            <div>
                                <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Notes</p>
                                <CellRenderer record={ticket} field={notesFieldObject} />
                                <button
                                    type="button"
                                    onClick={() => expandRecord(ticket)}
                                    className="mt-2 text-xs text-blue-700 dark:text-blue-300 hover:underline"
                                >
                                    Add or edit notes…
                                </button>
                            </div>
                        ) : notesField ? (
                            <EditableTextArea
                                label="Notes"
                                fieldName={notesField}
                                value={String(ticket.getCellValue(notesField) || '')}
                                disabled={saving}
                                onSave={updateField}
                            />
                        ) : (
                            <p className="text-sm text-gray-600 dark:text-gray-400">Add a long-text field named Notes to store internal ticket notes.</p>
                        )}
                        {ticketHasAttachments ? (
                            <div>
                                <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Supporting attachments</p>
                                {getAttachments(ticket, ATTACHMENTS_FIELD_NAME).length === 0 && (
                                    <p className="text-sm text-gray-500 dark:text-gray-400">No attachments yet.</p>
                                )}
                                <AttachmentList preview attachments={getAttachments(ticket, ATTACHMENTS_FIELD_NAME)} />
                                <button
                                    type="button"
                                    onClick={() => expandRecord(ticket)}
                                    className="mt-3 px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700"
                                >
                                    Upload files…
                                </button>
                            </div>
                        ) : (
                            <p className="text-sm text-gray-600 dark:text-gray-400">Add an attachment field named Attachments to the Tickets table to store supporting files.</p>
                        )}
                    </div>

                </div>

                <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 mb-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Message Thread</h3>
                        {messages.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setExpandAll(value => !value)}
                                className="text-sm text-blue-700 dark:text-blue-300 hover:underline"
                            >
                                {expandAll ? 'Collapse all' : 'Expand all'}
                            </button>
                        )}
                    </div>
                    <div className="space-y-4">
                        {[...messages].reverse().map((message: any) => (
                            <MessageCard key={message.id} message={message} expandAll={expandAll} />
                        ))}
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
                    <h3 className="text-lg font-semibold mb-4 text-gray-900 dark:text-white">New Reply</h3>

                    {/* Quick add previous contacts */}
                    {messages.length > 0 && (
                        <div className="mb-4 pb-4 border-b border-gray-200 dark:border-gray-700">
                            <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Quick add from thread:</p>
                            <div className="flex flex-wrap gap-2">
                                {Array.from(new Set(
                                    messages.flatMap((m: any) => {
                                        const emails = [];
                                        const from = m.getCellValue('From');
                                        const to = m.getCellValue('To');
                                        const cc = m.getCellValue('CC');
                                        if (from) emails.push(String(from));
                                        if (to) emails.push(String(to));
                                        if (cc) emails.push(String(cc));
                                        return emails.filter(Boolean);
                                    })
                                )).map((email, i) => (
                                    <button
                                        key={i}
                                        onClick={() => addEmail(String(email))}
                                        className="text-xs px-3 py-1 bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 rounded-full hover:bg-blue-200 dark:hover:bg-blue-800"
                                    >
                                        {String(email)}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="space-y-4">
                        {/* To Field */}
                        <div className="border border-gray-300 dark:border-gray-600 rounded p-3 bg-white dark:bg-gray-700">
                            <label className="text-sm text-gray-600 dark:text-gray-400 block mb-2">To:</label>
                            <div className="flex flex-wrap gap-2 mb-2">
                                {Array.isArray(replyTo) && replyTo.map(email => (
                                    <div key={email} className="flex items-center gap-1 bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 px-3 py-1 rounded-full text-sm">
                                        {email}
                                        <button
                                            onClick={() => removeEmail(email)}
                                            className="ml-1 hover:text-blue-600 dark:hover:text-blue-400"
                                        >
                                            ✕
                                        </button>
                                    </div>
                                ))}
                            </div>
                            <input
                                type="email"
                                placeholder="Add email..."
                                value={replyToInput}
                                onChange={(e) => setReplyToInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        addEmail(replyToInput);
                                    }
                                }}
                                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                            />
                        </div>

                        {/* CC Field */}
                        <div className="border border-gray-300 dark:border-gray-600 rounded p-3 bg-white dark:bg-gray-700">
                            <label className="text-sm text-gray-600 dark:text-gray-400 block mb-2">CC:</label>
                            <div className="flex flex-wrap gap-2 mb-2">
                                {Array.isArray(replyCc) && replyCc.map(email => (
                                    <div key={email} className="flex items-center gap-1 bg-gray-100 dark:bg-gray-600 text-gray-800 dark:text-gray-200 px-3 py-1 rounded-full text-sm">
                                        {email}
                                        <button
                                            onClick={() => removeEmail(email, 'cc')}
                                            className="ml-1 hover:text-gray-600 dark:hover:text-gray-400"
                                        >
                                            ✕
                                        </button>
                                    </div>
                                ))}
                            </div>
                            <input
                                type="email"
                                placeholder="Add email..."
                                value={replyCcInput}
                                onChange={(e) => setReplyCcInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        addEmail(replyCcInput, 'cc');
                                    }
                                }}
                                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                            />
                        </div>

                        {/* BCC Field */}
                        {hasBccField ? (
                            <div className="border border-gray-300 dark:border-gray-600 rounded p-3 bg-white dark:bg-gray-700">
                                <label className="text-sm text-gray-600 dark:text-gray-400 block mb-2">BCC:</label>
                                <div className="flex flex-wrap gap-2 mb-2">
                                    {replyBcc.map(email => (
                                        <div key={email} className="flex items-center gap-1 bg-gray-100 dark:bg-gray-600 text-gray-800 dark:text-gray-200 px-3 py-1 rounded-full text-sm">
                                            {email}
                                            <button
                                                onClick={() => removeEmail(email, 'bcc')}
                                                className="ml-1 hover:text-gray-600 dark:hover:text-gray-400"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    ))}
                                </div>
                                <input
                                    type="email"
                                    placeholder="Add email..."
                                    value={replyBccInput}
                                    onChange={(e) => setReplyBccInput(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            addEmail(replyBccInput, 'bcc');
                                        }
                                    }}
                                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                                />
                            </div>
                        ) : (
                            <p className="text-sm text-gray-600 dark:text-gray-400">Add a text field named BCC to the Messages table to enable BCC.</p>
                        )}

                        <input
                            type="text"
                            placeholder="Subject:"
                            value={replySubject}
                            onChange={(e) => setReplySubject(e.target.value)}
                            className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        />
                        <textarea
                            placeholder="Type your message..."
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white h-32 resize-none"
                        />
                        {canAttachToReply ? (
                            <div className="border border-gray-300 dark:border-gray-600 rounded p-3 bg-white dark:bg-gray-700">
                                <label className="text-sm text-gray-600 dark:text-gray-400 block mb-2">Attachments:</label>
                                {draftMessage && getAttachments(draftMessage, ATTACHMENTS_FIELD_NAME).length === 0 && (
                                    <p className="text-sm text-gray-500 dark:text-gray-400">Draft saved. No files attached yet.</p>
                                )}
                                {draftMessage && <AttachmentList preview attachments={getAttachments(draftMessage, ATTACHMENTS_FIELD_NAME)} />}
                                <div className="flex flex-wrap gap-2 mt-3">
                                    <button
                                        type="button"
                                        onClick={attachFilesToReply}
                                        disabled={draftBusy || !!pendingExpandId}
                                        className="px-4 py-2 bg-gray-600 text-white rounded text-sm font-medium hover:bg-gray-700 disabled:bg-gray-400"
                                    >
                                        {draftBusy || pendingExpandId ? 'Saving draft...' : draftMessage ? 'Add / manage files…' : 'Attach files…'}
                                    </button>
                                    {draftMessage && (
                                        <button
                                            type="button"
                                            onClick={discardDraft}
                                            disabled={draftBusy}
                                            className="px-4 py-2 text-sm font-medium text-red-700 dark:text-red-300 hover:underline disabled:opacity-50"
                                        >
                                            Discard draft
                                        </button>
                                    )}
                                </div>
                                {draftError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{draftError}</p>}
                                {draftMessage && draftSaveState !== 'idle' && (
                                    <p className={`mt-2 text-xs ${draftSaveState === 'error' ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>
                                        {draftSaveState === 'saving' ? 'Saving draft…' : draftSaveState === 'saved' ? 'Draft saved' : 'Could not autosave draft'}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <p className="text-sm text-gray-600 dark:text-gray-400">
                                To attach files to replies, add an attachment field named Attachments and a checkbox field named Draft to the Messages table.
                            </p>
                        )}
                        <button
                            onClick={handleReply}
                            disabled={sending || !replyBody.trim() || replyTo.length === 0}
                            className="w-full px-6 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:bg-gray-400"
                        >
                            {sending ? 'Sending...' : 'Send Reply'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// One email in the thread. Clean body always shown; AI summary on open.
function MessageCard({message, expandAll}: {message: any; expandAll: boolean}) {
    const [open, setOpen] = useState(false);
    useEffect(() => setOpen(expandAll), [expandAll]);

    const outbound = getCellText(message, 'Direction') === 'Outbound';
    const to = String(message.getCellValue('To') || '');
    const cc = String(message.getCellValue('CC') || '');
    const sentAt = message.getCellValue('Sent At') as string | undefined;
    const summary = getLongText(message, 'Summary (Full Email)');
    const headline = getLongText(message, 'Headline (Full Email)');
    const attachments = getAttachments(message, ATTACHMENTS_FIELD_NAME);

    const palette = outbound
        ? 'bg-blue-50 dark:bg-blue-900 border-blue-300 dark:border-blue-700 sm:ml-12'
        : 'bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 sm:mr-12';

    return (
        <div className={`p-4 rounded border-l-4 ${palette}`}>
            <div className="flex flex-wrap justify-between gap-2 mb-1">
                <p className="font-medium text-gray-900 dark:text-white [overflow-wrap:anywhere]">
                    {String(message.getCellValue('From') || 'Unknown')}
                </p>
                <span className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                    <span className={`px-2 py-0.5 font-semibold rounded-full ${outbound
                        ? 'bg-blue-200 dark:bg-blue-800 text-blue-900 dark:text-blue-100'
                        : 'bg-gray-200 dark:bg-gray-600 text-gray-800 dark:text-gray-100'}`}>
                        {outbound ? '↑ Outbound' : '↓ Inbound'}
                    </span>
                    {isQueued(message) ? (
                        <span className="px-2 py-0.5 font-semibold rounded-full bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200">Queued</span>
                    ) : outbound ? (
                        <span className="px-2 py-0.5 font-semibold rounded-full bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200">Sent ✓</span>
                    ) : null}
                    {(sentAt ? new Date(sentAt) : message.createdTime).toLocaleString()}
                </span>
            </div>
            {(to || cc) && (
                <p className="text-xs text-gray-600 dark:text-gray-400 mb-2 [overflow-wrap:anywhere]">
                    {to && <>To: {to}</>}{to && cc ? ' · ' : ''}{cc && <>CC: {cc}</>}
                </p>
            )}
            <p className="text-sm font-semibold text-gray-900 dark:text-white mb-2">
                {String(message.getCellValue('Subject') || '')}
            </p>
            {hasField(message.parentTable, 'Message Body') ? (
                <div className="text-sm text-gray-800 dark:text-gray-200 [overflow-wrap:anywhere]">
                    <CellRenderer
                        record={message}
                        field={message.parentTable.getFieldByName('Message Body')}
                    />
                </div>
            ) : null}
            <AttachmentList preview attachments={attachments} />

            <button
                type="button"
                onClick={() => setOpen(value => !value)}
                aria-expanded={open}
                className="mt-3 text-sm text-blue-700 dark:text-blue-300 hover:underline"
            >
                {open ? '▾ Hide details' : '▸ Show details'}
            </button>
            {open && (
                <div className="mt-3 pt-3 border-t border-gray-300 dark:border-gray-600 space-y-3">
                    {(headline || summary) && (
                        <div className="p-3 rounded bg-white dark:bg-gray-800 text-sm">
                            <p className="text-xs font-semibold uppercase text-gray-500 dark:text-gray-400 mb-1">Summary</p>
                            {headline && <p className="font-semibold text-gray-900 dark:text-white">{headline}</p>}
                            {summary && <p className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap [overflow-wrap:anywhere]">{summary}</p>}
                        </div>
                    )}
                    <button type="button" onClick={() => expandRecord(message)} className="text-xs text-gray-600 dark:text-gray-400 hover:underline">
                        Open record…
                    </button>
                </div>
            )}
        </div>
    );
}

function EditableSelect({label, value, options, optionLabels = {}, disabled, onChange}: {
    label: string;
    value: string;
    options: string[];
    optionLabels?: Record<string, string>;
    disabled: boolean;
    onChange: (value: string) => void;
}) {
    return (
        <div>
            <label className="text-sm text-gray-600 dark:text-gray-400 block mb-1">{label}</label>
            <select
                value={value}
                disabled={disabled}
                onChange={e => onChange(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
            >
                {label === 'Assigned To' && <option value="">Unassigned</option>}
                {options.map(option => <option key={option} value={option}>{optionLabels[option] || option}</option>)}
            </select>
        </div>
    );
}

function EditableTextArea({label, fieldName, value, disabled, clickToEdit = false, onSave}: {
    label: string;
    fieldName: string;
    value: string;
    disabled: boolean;
    clickToEdit?: boolean;
    onSave: (fieldName: string, value: string) => Promise<void>;
}) {
    const [draft, setDraft] = useState(value);
    const [editing, setEditing] = useState(!clickToEdit || !value);

    const saveDraft = async () => {
        if (draft !== value) await onSave(fieldName, draft);
        if (clickToEdit && draft) setEditing(false);
    };

    if (clickToEdit && !editing && value) {
        return (
            <div>
                <label className="text-sm text-gray-600 dark:text-gray-400 block mb-1">{label}</label>
                <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="w-full min-h-12 px-3 py-2 text-left whitespace-pre-wrap break-words [overflow-wrap:anywhere] border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:border-blue-500"
                >
                    {value || `Click to add ${label.toLowerCase()}...`}
                </button>
            </div>
        );
    }

    return (
        <div>
            <label htmlFor={fieldName} className="text-sm text-gray-600 dark:text-gray-400 block mb-1">{label}</label>
            <textarea
                id={fieldName}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                disabled={disabled}
                rows={Math.min(40, Math.max(4, draft.split('\n').length + 1))}
                placeholder={`Add ${label.toLowerCase()}...`}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm resize-y"
            />
            <button
                type="button"
                onClick={saveDraft}
                disabled={disabled || draft === value}
                className="mt-2 px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:bg-gray-400"
            >
                {disabled ? 'Saving...' : 'Save'}
            </button>
        </div>
    );
}

function StatCard({label, value, color = 'gray'}: {label: string; value: number; color?: string}) {
    const bgColor = {
        blue: 'bg-blue-50 dark:bg-blue-900',
        yellow: 'bg-yellow-50 dark:bg-yellow-900',
        green: 'bg-green-50 dark:bg-green-900',
        red: 'bg-red-50 dark:bg-red-900',
        gray: 'bg-gray-50 dark:bg-gray-800',
    }[color];

    const textColor = {
        blue: 'text-blue-700 dark:text-blue-200',
        yellow: 'text-yellow-700 dark:text-yellow-200',
        green: 'text-green-700 dark:text-green-200',
        red: 'text-red-700 dark:text-red-200',
        gray: 'text-gray-700 dark:text-gray-200',
    }[color];

    return (
        <div className={`${bgColor} rounded-lg p-4`}>
            <p className="text-sm font-medium text-gray-600 dark:text-gray-400">{label}</p>
            <p className={`text-3xl font-bold ${textColor}`}>{value}</p>
        </div>
    );
}

function StatusBadge({status}: {status: string}) {
    const colors: Record<string, string> = {
        'New': 'bg-indigo-100 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-200',
        'Open': 'bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200',
        'In Progress': 'bg-yellow-100 dark:bg-yellow-900 text-yellow-800 dark:text-yellow-200',
        'Resolved': 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200',
        'Closed': 'bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-200',
    };

    return (
        <span className={`px-3 py-1 text-xs font-semibold rounded-full ${colors[status] || colors['Open']}`}>
            {status}
        </span>
    );
}

function PriorityBadge({priority}: {priority: string}) {
    const colors: Record<string, string> = {
        'Urgent': 'bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200',
        'High': 'bg-orange-100 dark:bg-orange-900 text-orange-800 dark:text-orange-200',
        'Medium': 'bg-yellow-100 dark:bg-yellow-900 text-yellow-800 dark:text-yellow-200',
        'Low': 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200',
    };

    return (
        <span className={`px-3 py-1 text-xs font-semibold rounded-full ${colors[priority] || colors['Low']}`}>
            {priority}
        </span>
    );
}

initializeBlock({interface: () => <TicketingBlock />});