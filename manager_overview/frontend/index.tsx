import {initializeBlock, useBase, useRecords} from '@airtable/blocks/interface/ui';
import {useState} from 'react';
import './style.css';

const TICKETS_TABLE_ID = 'tblbjyjJhP4i5TGcG';
const ASSIGNEE_FIELD = 'Assigned To';

function cellText(record: any, fieldName: string) {
    const value = record.getCellValue(fieldName);
    return typeof value === 'string' ? value : value?.name || '';
}

function assignee(record: any) {
    const value = record.getCellValue(ASSIGNEE_FIELD);
    return Array.isArray(value) ? value[0] || null : value;
}

function ManagerOverview() {
    const base = useBase();
    const ticketsTable = base.getTableById(TICKETS_TABLE_ID);
    const tickets = useRecords(ticketsTable);
    const [statusFilter, setStatusFilter] = useState('all');
    const [sortBy, setSortBy] = useState<'completed' | 'active' | 'avg-days' | 'name'>('completed');
    const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);

    const visibleTickets = tickets.filter(ticket => {
        const status = cellText(ticket, 'Status');
        if (statusFilter === 'active') return !['Resolved', 'Closed'].includes(status);
        return statusFilter === 'all' || status === statusFilter;
    });

    const visibleWorkers = new Map<string, {
        id: string;
        name: string;
        total: number;
        active: number;
        resolved: number;
        closed: number;
        completed: number;
        urgent: number;
        totalDays: number;
        avgDays: number;
        completionRate: number;
        tickets: typeof tickets;
    }>();
    visibleTickets.forEach(ticket => {
        const owner = assignee(ticket);
        const key = owner?.id || 'unassigned';
        const current = visibleWorkers.get(key) || {
            id: key,
            name: owner?.name || owner?.email || 'Unassigned',
            total: 0,
            active: 0,
            resolved: 0,
            closed: 0,
            completed: 0,
            urgent: 0,
            totalDays: 0,
            avgDays: 0,
            completionRate: 0,
            tickets: [],
        };
        const status = cellText(ticket, 'Status');
        current.total += 1;
        current.active += !['Resolved', 'Closed'].includes(status) ? 1 : 0;
        current.resolved += status === 'Resolved' ? 1 : 0;
        current.closed += status === 'Closed' ? 1 : 0;
        current.completed += ['Resolved', 'Closed'].includes(status) ? 1 : 0;
        current.urgent += cellText(ticket, 'Priority') === 'Urgent' ? 1 : 0;
        current.totalDays += Number(ticket.getCellValue('Days Open') || 0);
        current.avgDays = Math.round(current.totalDays / current.total);
        current.completionRate = current.total > 0 ? Math.round((current.completed / current.total) * 100) : 0;
        current.tickets.push(ticket);
        visibleWorkers.set(key, current);
    });

    const activeCount = tickets.filter(ticket => !['Resolved', 'Closed'].includes(cellText(ticket, 'Status'))).length;
    const completedCount = tickets.filter(ticket => ['Resolved', 'Closed'].includes(cellText(ticket, 'Status'))).length;
    const urgentCount = tickets.filter(ticket => cellText(ticket, 'Priority') === 'Urgent').length;
    const unassignedCount = tickets.filter(ticket => !assignee(ticket)).length;

    const rows = Array.from(visibleWorkers.values()).sort((a, b) => {
        if (sortBy === 'completed') return b.completed - a.completed;
        if (sortBy === 'active') return b.active - a.active;
        if (sortBy === 'avg-days') return b.avgDays - a.avgDays;
        return a.name.localeCompare(b.name);
    });
    const selectedWorker = rows.find(worker => worker.id === selectedWorkerId);

    return (
        <div className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white">
            <div className="max-w-7xl mx-auto p-6">
                <div className="flex flex-wrap justify-between items-end gap-4 mb-8">
                    <div>
                        <p className="text-sm font-semibold text-blue-600 dark:text-blue-400 uppercase">Support operations</p>
                        <h1 className="text-3xl font-bold mt-1">Manager Overview</h1>
                        <p className="text-gray-600 dark:text-gray-400 mt-2">Team workload, urgency, and ticket outcomes.</p>
                    </div>
                    <div className="flex gap-3">
                        <div>
                            <label htmlFor="manager-status-filter" className="text-sm font-medium block mb-1">View</label>
                            <select id="manager-status-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-sm">
                                <option value="all">All tickets</option>
                                <option value="active">Active only</option>
                                <option value="New">New</option>
                                <option value="Open">Open</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Resolved">Resolved</option>
                                <option value="Closed">Closed</option>
                            </select>
                        </div>
                        {!selectedWorker && (
                            <div>
                                <label htmlFor="manager-sort-filter" className="text-sm font-medium block mb-1">Sort by</label>
                                <select id="manager-sort-filter" value={sortBy} onChange={event => setSortBy(event.target.value as any)} className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-sm">
                                    <option value="completed">Completed (high to low)</option>
                                    <option value="active">Active tickets (high to low)</option>
                                    <option value="avg-days">Avg. days open (high to low)</option>
                                    <option value="name">Name (A to Z)</option>
                                </select>
                            </div>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    <Metric label="Active tickets" value={activeCount} tone="blue" />
                    <Metric label="Completed" value={completedCount} tone="green" />
                    <Metric label="Urgent" value={urgentCount} tone="red" />
                    <Metric label="Unassigned" value={unassignedCount} tone="yellow" />
                </div>

                {selectedWorker ? (
                    <section className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
                        <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex flex-wrap justify-between items-start gap-3">
                            <div>
                                <button type="button" onClick={() => setSelectedWorkerId(null)} className="text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline mb-2">
                                    ← All employees
                                </button>
                                <h2 className="text-xl font-semibold">{selectedWorker.name}</h2>
                                <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">Assigned tickets and performance</p>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 text-sm">
                                <div>
                                    <p className="text-gray-500 dark:text-gray-400 text-xs mb-1">Total tickets</p>
                                    <p className="text-2xl font-bold text-gray-900 dark:text-white">{selectedWorker.total}</p>
                                </div>
                                <div>
                                    <p className="text-gray-500 dark:text-gray-400 text-xs mb-1">Completed</p>
                                    <p className="text-2xl font-bold text-green-700 dark:text-green-300">{selectedWorker.completed}</p>
                                    <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">{selectedWorker.completionRate}% completion</p>
                                </div>
                                <div>
                                    <p className="text-gray-500 dark:text-gray-400 text-xs mb-1">Active</p>
                                    <p className="text-2xl font-bold text-blue-700 dark:text-blue-300">{selectedWorker.active}</p>
                                </div>
                                <div>
                                    <p className="text-gray-500 dark:text-gray-400 text-xs mb-1">Avg days open</p>
                                    <p className="text-2xl font-bold text-gray-900 dark:text-white">{selectedWorker.avgDays}</p>
                                </div>
                                <div>
                                    <p className="text-gray-500 dark:text-gray-400 text-xs mb-1">Urgent</p>
                                    <p className="text-2xl font-bold text-red-700 dark:text-red-300">{selectedWorker.urgent}</p>
                                </div>
                                <div>
                                    <p className="text-gray-500 dark:text-gray-400 text-xs mb-1">Resolved/Closed</p>
                                    <p className="text-xs text-gray-600 dark:text-gray-400">{selectedWorker.resolved} / {selectedWorker.closed}</p>
                                </div>
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-gray-100 dark:bg-gray-700">
                                    <tr>{['Ticket', 'Issue', 'Status', 'Priority', 'Days Open'].map(label => <th key={label} className="px-5 py-3 text-left text-sm font-semibold">{label}</th>)}</tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                                    {selectedWorker.tickets.length > 0 ? selectedWorker.tickets.map(ticket => (
                                        <tr key={ticket.id}>
                                            <td className="px-5 py-3 text-sm font-medium">{String(ticket.getCellValue('Ticket ID') || ticket.id)}</td>
                                            <td className="px-5 py-3 text-sm">{String(ticket.getCellValue('Issue Description') || 'No description')}</td>
                                            <td className="px-5 py-3 text-sm">{cellText(ticket, 'Status') || '—'}</td>
                                            <td className="px-5 py-3 text-sm">{cellText(ticket, 'Priority') || '—'}</td>
                                            <td className="px-5 py-3 text-sm">{Number(ticket.getCellValue('Days Open') || 0)}</td>
                                        </tr>
                                    )) : <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-gray-600 dark:text-gray-400">No tickets match this view.</td></tr>}
                                </tbody>
                            </table>
                        </div>
                    </section>
                ) : (
                    <section className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
                        <div className="p-5 border-b border-gray-200 dark:border-gray-700">
                            <h2 className="text-lg font-semibold">Team performance</h2>
                            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">Employee workload and completion rates. Click on an employee to see their tickets.</p>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-gray-100 dark:bg-gray-700">
                                    <tr>{['Employee', 'Total', 'Completed', 'Completion %', 'Active', 'Urgent', 'Avg Days Open'].map(label => <th key={label} className="px-5 py-3 text-left text-sm font-semibold">{label}</th>)}</tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                                    {rows.length > 0 ? rows.map(worker => (
                                        <tr key={worker.id} onClick={() => setSelectedWorkerId(worker.id)} className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700">
                                            <td className="px-5 py-3 text-sm font-medium text-blue-700 dark:text-blue-300">{worker.name}</td>
                                            <td className="px-5 py-3 text-sm">{worker.total}</td>
                                            <td className="px-5 py-3 text-sm">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-semibold text-green-700 dark:text-green-300">{worker.completed}</span>
                                                </div>
                                            </td>
                                            <td className="px-5 py-3 text-sm">
                                                <div className="flex items-center gap-2">
                                                    <div className="w-20 h-2 bg-gray-200 dark:bg-gray-600 rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full bg-green-500 dark:bg-green-400 transition-all"
                                                            style={{width: `${worker.completionRate}%`}}
                                                        />
                                                    </div>
                                                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300 w-10 text-right">{worker.completionRate}%</span>
                                                </div>
                                            </td>
                                            <td className="px-5 py-3 text-sm font-semibold text-blue-700 dark:text-blue-300">{worker.active}</td>
                                            <td className="px-5 py-3 text-sm text-red-700 dark:text-red-300">{worker.urgent}</td>
                                            <td className="px-5 py-3 text-sm">{worker.avgDays} days</td>
                                        </tr>
                                    )) : <tr><td colSpan={7} className="px-5 py-8 text-center text-sm text-gray-600 dark:text-gray-400">No tickets match this view.</td></tr>}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
}

function Metric({label, value, tone}: {label: string; value: number; tone: 'blue' | 'green' | 'red' | 'yellow'}) {
    const styles = {
        blue: 'bg-blue-50 text-blue-800 dark:bg-blue-900 dark:text-blue-100',
        green: 'bg-green-50 text-green-800 dark:bg-green-900 dark:text-green-100',
        red: 'bg-red-50 text-red-800 dark:bg-red-900 dark:text-red-100',
        yellow: 'bg-yellow-50 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100',
    };
    return <div className={`${styles[tone]} rounded-lg p-4`}><p className="text-sm font-medium">{label}</p><p className="text-3xl font-bold mt-1">{value}</p></div>;
}

initializeBlock({interface: () => <ManagerOverview />});
