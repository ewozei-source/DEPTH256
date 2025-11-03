/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { GoogleGenAI, GenerateContentResponse, GroundingChunk, Chat } from '@google/genai';
import { createChart, ColorType, IChartApi, ISeriesApi, PriceLineOptions } from 'lightweight-charts';


// --- Type Definitions ---
interface AnalysisSource {
    title: string;
    uri: string;
}

interface ReasoningPoint {
    id: string; // e.g., 'quant_1', 'qual_2'
    title: string;
    content: string;
    isAmended?: boolean;
    amendment?: string;
}

interface KaitoTradePlan {
    entry: number;
    stopLoss: number;
    takeProfit: number;
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    reasoning: string;
}

interface AureliusTradeDecision {
    id: number;
    timestamp: string;
    action: 'OPEN' | 'CLOSE' | 'HOLD' | 'MANUAL_ADD' | 'MANUAL_REMOVE';
    ticker: string;
    decisionPrice: number; // The price at the time of analysis
    executedPrice?: number; // The final average price after execution
    shares?: number; // Optional for HOLD
    reasoningPoints: ReasoningPoint[];
    keyFindings?: string; // For dossier
    sources?: AnalysisSource[];
    dialogueHistory?: ChatMessage[];
}

interface KaitoTradeDecision {
     id: number;
     timestamp: string;
     action: 'LONG' | 'SHORT' | 'CLOSE_TRADE';
     ticker: string;
     decisionPrice: number;
     executedPrice?: number;
     shares: number;
     tradePlan: KaitoTradePlan;
     keyFindings?: string; // For dossier
     sources?: AnalysisSource[];
}

type UnifiedTradeDecision = AureliusTradeDecision | KaitoTradeDecision;

interface PortfolioAsset {
    id: number;
    name: string;
    ticker: string;
    shares: number;
    purchasePrice: number;
    currentPrice: number;
    yoc: number; // Yield on Cost
    convictionScore: number; // From Dossier
}

interface KaitoPosition {
    id: number;
    ticker: string;
    direction: 'LONG' | 'SHORT';
    entryPrice: number;
    currentPrice: number;
    shares: number;
    pnl: number;
    tradePlan: KaitoTradePlan;
}

interface AnalysisResult {
    decision: 'HOLD' | 'OPEN';
    fullReport: AureliusTradeDecision;
    companyName: string;
}

interface KaitoAnalysisResult {
    decision: 'PASS' | 'LONG' | 'SHORT';
    fullReport: KaitoTradeDecision | null;
}

interface OnyxHedge {
    id: string;
    instrument: string; // e.g., "SPY PUT", "VIX CALL"
    quantity: number;
    rationale: string;
    status: 'Active' | 'Closed';
}

interface YieldCurvePoint {
    maturity: string;
    rate: string;
}


// --- Hermes Nexus Types ---
type ExecutionStrategy = 'TWAP' | 'AGGRESSIVE_MARKET';
interface ActiveExecution {
    id: number;
    proposal: UnifiedTradeDecision;
    strategy: ExecutionStrategy;
    sharesToExecute: number;
    sharesExecuted: number;
    totalCost: number;
    status: 'EXECUTING' | 'COMPLETED';
    progressIntervalId?: number;
}

interface OrderBookLevel {
    price: number;
    size: number;
}
interface MarketData {
    ticker: string;
    price: number;
    volume: number;
    bids: OrderBookLevel[];
    asks: OrderBookLevel[];
}


// --- Dossier System Types ---
interface AnalysisSummary {
    timestamp: string;
    action: 'OPEN' | 'HOLD' | 'CLOSE' | 'LONG' | 'SHORT' | 'PASS' | 'CLOSE_TRADE';
    keyFindings: string;
}

interface DossierSignalPerformance {
    wins: number;
    losses: number;
}

interface CompanyDossier {
    ticker: string;
    companyName: string;
    // For Aurelius
    aureliusConvictionScore: number; // e.g., 0-100, starts at 50
    aureliusAnalysisHistory: (AnalysisSummary | AureliusTradeDecision)[];
    // For Kaito
    kaitoSignalPerformance: DossierSignalPerformance;
    kaitoAnalysisHistory: (AnalysisSummary | KaitoTradeDecision)[];
}

// --- Chat System Types ---
interface ChatMessage {
    id: number;
    role: 'user' | 'ai';
    content: string;
    isThinking?: boolean;
}

interface ActiveChat {
    isOpen: boolean;
    context: {
        analysis: AureliusTradeDecision;
        pointId: string;
    } | null;
    messages: ChatMessage[];
    instance: Chat | null;
}

// HACK: This is to fix a potential type definition issue with lightweight-charts
// where addCandlestickSeries is not found on IChartApi.
interface ChartWithCandlestick extends IChartApi {
    addCandlestickSeries(options?: any): any;
}

interface ChartWithArea extends IChartApi {
    addAreaSeries(options?: any): ISeriesApi<'Area'>;
}

type AgentTask = 'STRATEGIST' | 'CYRUS_SCREEN' | 'AURELIUS_SCAN' | 'AURELIUS_MONITOR' | 'ONYX_HEDGE' | 'KAITO_SCAN_MONITOR';
type StrategicMandate = 'AGGRESSIVE_GROWTH' | 'BALANCED_OPERATION' | 'CAPITAL_PRESERVATION';

interface Notification {
    id: number;
    message: string;
    timestamp: string;
    read: boolean;
}


// --- Centralized State Management ---
const state = {
    settings: {
        currency: 'USD',
        theme: 'dark'
    },
    portfolio: [] as PortfolioAsset[],
    tradeLog: [] as UnifiedTradeDecision[],
    proposals: [] as UnifiedTradeDecision[],
    dossiers: {} as { [key: string]: CompanyDossier },
    cashBalance: 100000,
    kaito: {
        openPositions: [] as KaitoPosition[],
        proposals: [] as KaitoTradeDecision[],
        selectedTicker: null as string | null,
        chart: null as IChartApi | null,
    },
    onyx: {
        riskScore: 0,
        riskNarrative: 'Risk analysis pending. Activate autonomous mode.',
        activeHedges: [] as OnyxHedge[],
        sources: [] as AnalysisSource[],
        yieldCurveData: [] as YieldCurvePoint[],
    },
    hermes: {
        activeExecutions: [] as ActiveExecution[],
        marketData: {} as Record<string, MarketData>
    },
    strategicMandate: {
        current: 'BALANCED_OPERATION' as StrategicMandate,
        rationale: 'System initialized in Balanced Operation mode.',
        isUserOverride: false,
    },
    cyrus: {
        screenedTickers: [] as string[],
        rationale: "Cyrus is pending its first scan.",
    },
    watchlist: [] as string[],
    isAiWorking: false,
    isLoopActive: true,
    activeLoopTimeoutId: null as number | null,
    nextLoopExecutionTime: 0,
    countdownIntervalId: null as number | null,
    lastMonitoredPortfolioIndex: 0,
    currentAureliusAnalysis: null as AnalysisResult | null,
    currentKaitoAnalysis: null as KaitoAnalysisResult | null,
    selectedDossier: null as string | null,
    dossierChart: null as IChartApi | null,
    equityChart: null as IChartApi | null,
    equityHistory: [] as { time: string, value: number }[],
    notifications: [] as Notification[],
    systemActivityLog: [] as string[],
    currentActivity: 'System Idle. Activate autonomous mode.',
    activeChat: {
        isOpen: false,
        context: null,
        messages: [],
        instance: null
    } as ActiveChat,
    strategyRunner: {
        isRunning: false,
        config: {
            symbol: 'SPY',
            emaFast: 21,
            emaSlow: 55,
            scanInterval: 5000,
        },
        log: [] as string[],
        lastSignal: null as 'BUY' | 'SELL' | null,
        intervalId: null as number | null,
    }
};


// --- AI and Library Initialization ---
let ai: GoogleGenAI | null = null;
let hermesNexus: HermesNexus;


// --- DOM Element Selectors ---
const views = document.querySelectorAll('.view');
const navItems = document.querySelectorAll('.nav-item');
const dashboardTotalEquityMetric = document.getElementById('dashboard-total-equity-metric') as HTMLParagraphElement;
const dashboardCashBalance = document.getElementById('dashboard-cash-balance') as HTMLParagraphElement;
const dashboardHoldingsCount = document.getElementById('dashboard-holdings-count') as HTMLParagraphElement;
const dashboardKaitoPnlMetric = document.getElementById('dashboard-kaito-pnl-metric') as HTMLParagraphElement;
const dashboardOnyxHedgesMetric = document.getElementById('dashboard-onyx-hedges-metric') as HTMLParagraphElement;
const dashboardProposals = document.getElementById('dashboard-proposals') as HTMLDivElement;
const systemStatusContent = document.getElementById('system-status-content') as HTMLDivElement;
const strategicCommandContent = document.getElementById('strategic-command-content') as HTMLDivElement;
const marketScreenerContent = document.getElementById('market-screener-content') as HTMLDivElement;
const orderExecutionContent = document.getElementById('order-execution-status-content') as HTMLDivElement;
const portfolioContent = document.getElementById('portfolio-content') as HTMLDivElement;
const thesisForm = document.getElementById('thesis-form') as HTMLFormElement;
const tickerInput = document.getElementById('ticker-input') as HTMLInputElement;
const analyzeButton = document.getElementById('analyze-button') as HTMLButtonElement;
const thesisResultsContent = document.getElementById('thesis-results-content') as HTMLDivElement;
const tradeLogContent = document.getElementById('trade-log-content') as HTMLDivElement;
const settingsCurrencySelect = document.getElementById('settings-currency') as HTMLSelectElement;
const exportDataBtn = document.getElementById('export-data-btn') as HTMLButtonElement;
const clearDataBtn = document.getElementById('clear-data-btn') as HTMLButtonElement;
const themeToggleCheckbox = document.getElementById('theme-toggle-checkbox') as HTMLInputElement;
const autonomousModeToggle = document.getElementById('autonomous-mode-toggle') as HTMLInputElement;
const sidebarIndicator = document.getElementById('sidebar-indicator') as HTMLDivElement;
// Kaito UI Elements
const kaitoOpenPositions = document.getElementById('kaito-open-positions') as HTMLDivElement;
const kaitoProposalsEl = document.getElementById('kaito-proposals') as HTMLDivElement;
const kaitoView = document.getElementById('kaito-view') as HTMLDivElement;
const kaitoChartContainer = document.getElementById('kaito-chart-container') as HTMLDivElement;
const kaitoChartTitle = document.getElementById('kaito-chart-title') as HTMLHeadingElement;
// Onyx UI Elements
const onyxRiskGauge = document.getElementById('onyx-risk-gauge');
const onyxRiskNarrative = document.getElementById('onyx-risk-narrative') as HTMLPreElement;
const onyxActiveHedges = document.getElementById('onyx-active-hedges');
const onyxSourcesContent = document.getElementById('onyx-sources-content') as HTMLDivElement;
// Dossier UI Elements
const dossierListPanel = document.getElementById('dossier-list-panel') as HTMLDivElement;
const dossierDetailPanel = document.getElementById('dossier-detail-panel') as HTMLDivElement;
// Chat Modal Elements
const chatModal = document.getElementById('chat-modal') as HTMLDivElement;
const chatModalBackdrop = document.getElementById('chat-modal-backdrop') as HTMLDivElement;
const chatModalCloseBtn = document.getElementById('chat-modal-close-btn') as HTMLButtonElement;
const chatModalBody = document.getElementById('chat-modal-body') as HTMLDivElement;
const chatForm = document.getElementById('chat-form') as HTMLFormElement;
const chatInput = document.getElementById('chat-input') as HTMLInputElement;
const chatSendBtn = document.getElementById('chat-send-btn') as HTMLButtonElement;
// Watchlist UI Elements
const watchlistForm = document.getElementById('watchlist-form') as HTMLFormElement;
const watchlistTickerInput = document.getElementById('watchlist-ticker-input') as HTMLInputElement;
const watchlistList = document.getElementById('watchlist-list') as HTMLDivElement;
const scanWatchlistBtn = document.getElementById('scan-watchlist-btn') as HTMLButtonElement;
// New Elements
const equityChartEl = document.getElementById('equity-chart');
const allocationChartEl = document.getElementById('portfolio-allocation-chart');
const notificationBell = document.getElementById('notification-bell');
const notificationIndicator = document.querySelector('.notification-indicator');
const notificationPanel = document.getElementById('notification-panel');
const notificationList = document.getElementById('notification-list');
const cashAdjustmentForm = document.getElementById('cash-adjustment-form');
const manualTradeForm = document.getElementById('manual-trade-form');
// Strategy Runner Elements
const strategyRunnerForm = document.getElementById('strategy-runner-form') as HTMLFormElement;
const strategyRunnerLog = document.getElementById('strategy-runner-log') as HTMLDivElement;
const strategyStartBtn = document.getElementById('strategy-start-btn') as HTMLButtonElement;
const strategyStopBtn = document.getElementById('strategy-stop-btn') as HTMLButtonElement;


// --- Hermes Nexus: Execution & Data ---
class HermesNexus {
    private marketDataIntervalId: number | null = null;
    private trackedTickers: Set<string> = new Set(['SPY', 'QQQ']);
    private historicalDataCache: { [key: string]: any[] } = {};

    constructor() {
        this.initializeMarketData();
    }

    private initializeMarketData() {
        this.trackedTickers.forEach(ticker => this.createOrUpdateMarketData(ticker));
    }

    public start() {
        if (this.marketDataIntervalId) clearInterval(this.marketDataIntervalId);
        this.marketDataIntervalId = window.setInterval(() => this.updateMarketData(), 2000);
        logSystemActivity('Hermes Nexus online. Live data feed started.');
    }

    public addTrackedTicker(ticker: string) {
        if (!this.trackedTickers.has(ticker)) {
            this.trackedTickers.add(ticker);
            this.createOrUpdateMarketData(ticker);
            logSystemActivity(`Hermes is now tracking ${ticker}.`);
        }
    }
    
    public getMarketData(ticker: string): MarketData | undefined {
        return state.hermes.marketData[ticker];
    }
    
    public getHistoricalData(ticker: string): any[] {
        if (this.historicalDataCache[ticker]) {
            return this.historicalDataCache[ticker];
        }

        const data = [];
        let date = new Date();
        const currentPrice = this.getMarketData(ticker)?.price || 200 + Math.random() * 200;
        let lastClose = currentPrice;

        for (let i = 0; i < 252; i++) { // Approx 1 year of trading days
            const open = lastClose * (1 + (Math.random() - 0.495) * 0.05); // Skew slightly positive
            const close = open * (1 + (Math.random() - 0.49) * 0.06);
            const high = Math.max(open, close) * (1 + Math.random() * 0.02);
            const low = Math.min(open, close) * (1 - Math.random() * 0.02);
            
            const year = date.getFullYear();
            const month = (date.getMonth() + 1).toString().padStart(2, '0');
            const day = date.getDate().toString().padStart(2, '0');
            const formattedDate = `${year}-${month}-${day}`;

            data.unshift({ time: formattedDate, open, high, low, close });

            lastClose = close;
            date.setDate(date.getDate() - (i % 5 === 0 ? 3 : 1)); // Simulate weekends
        }
        
        this.historicalDataCache[ticker] = data;
        return data;
    }

    private createOrUpdateMarketData(ticker: string, isUpdate = false) {
        if (!isUpdate || !state.hermes.marketData[ticker]) {
            const price = 100 + (Math.random() * 400);
            state.hermes.marketData[ticker] = {
                ticker,
                price,
                volume: 100000 + Math.random() * 500000,
                bids: this.generateOrderBookSide(price, 10, 'BID'),
                asks: this.generateOrderBookSide(price, 10, 'ASK'),
            };
        } else {
            const currentData = state.hermes.marketData[ticker];
            const volatility = 0.015;
            const changePercent = (Math.random() * volatility) - (volatility / 2);
            const newPrice = currentData.price * (1 + changePercent);
            
            currentData.price = newPrice;
            currentData.volume += Math.random() * 5000;
            currentData.bids = this.generateOrderBookSide(newPrice, 10, 'BID');
            currentData.asks = this.generateOrderBookSide(newPrice, 10, 'ASK');
        }
    }
    
    private generateOrderBookSide(midPrice: number, levels: number, type: 'BID' | 'ASK'): OrderBookLevel[] {
        const book: OrderBookLevel[] = [];
        let price = type === 'BID' ? midPrice - 0.01 : midPrice + 0.01;
        for (let i = 0; i < levels; i++) {
            book.push({
                price,
                size: Math.floor(Math.random() * 50) + 10, // shares in lots
            });
            const priceChange = (Math.random() * 0.02) + 0.01;
            price += (type === 'BID' ? -priceChange : priceChange);
        }
        return book;
    }
    
    private updateMarketData() {
        let portfolioChanged = false;
        this.trackedTickers.forEach(ticker => this.createOrUpdateMarketData(ticker, true));

        state.portfolio.forEach(asset => {
            const marketData = this.getMarketData(asset.ticker);
            if (marketData) {
                asset.currentPrice = marketData.price;
                portfolioChanged = true;
            }
        });
        state.kaito.openPositions.forEach(pos => {
            const marketData = this.getMarketData(pos.ticker);
            if (marketData) {
                pos.currentPrice = marketData.price;
                pos.pnl = (pos.currentPrice - pos.entryPrice) * pos.shares * (pos.direction === 'LONG' ? 1 : -1);
                portfolioChanged = true;
            }
        });

        if (portfolioChanged) {
            renderPortfolio();
            renderDashboard();
            renderKaitoView();
        }
    }
    
    public executeTwapOrder(proposal: UnifiedTradeDecision, totalShares: number) {
        const execution: ActiveExecution = {
            id: proposal.id, proposal, strategy: 'TWAP',
            sharesToExecute: totalShares, sharesExecuted: 0,
            totalCost: 0, status: 'EXECUTING',
        };

        logSystemActivity(`Hermes: Initiating TWAP execution for ${totalShares} shares of ${proposal.ticker}.`);
        state.hermes.activeExecutions.push(execution);

        const duration = 30000; // 30 seconds
        const chunks = 10;
        const interval = duration / chunks;
        const sharesPerChunk = Math.ceil(totalShares / chunks);

        execution.progressIntervalId = window.setInterval(() => {
            const marketData = this.getMarketData(proposal.ticker);
            if (!marketData) {
                console.error(`No market data for ${proposal.ticker} during TWAP.`);
                clearInterval(execution.progressIntervalId);
                // Fail the order here in a real scenario
                return;
            }
            
            const sharesToExecuteNow = Math.min(sharesPerChunk, execution.sharesToExecute - execution.sharesExecuted);
            if (sharesToExecuteNow <= 0) {
                 clearInterval(execution.progressIntervalId);
                 this.finalizeExecution(execution);
                 return;
            }

            const executionPrice = marketData.price; // Simplified
            execution.sharesExecuted += sharesToExecuteNow;
            execution.totalCost += sharesToExecuteNow * executionPrice;
            
            logSystemActivity(`Hermes TWAP: Executed ${sharesToExecuteNow} ${proposal.ticker} @ ${formatCurrency(executionPrice, state.settings.currency)}`);
            renderOrderExecutionStatus();

            if (execution.sharesExecuted >= execution.sharesToExecute) {
                clearInterval(execution.progressIntervalId);
                this.finalizeExecution(execution);
            }

        }, interval);
    }
    
    private finalizeExecution(execution: ActiveExecution) {
        execution.status = 'COMPLETED';
        const finalAvgPrice = execution.totalCost / execution.sharesExecuted;
        
        const proposal = execution.proposal;
        proposal.executedPrice = finalAvgPrice;
        proposal.shares = execution.sharesExecuted;
        
        if (proposal.action === 'OPEN' && 'reasoningPoints' in proposal) {
            const cost = execution.totalCost;
            state.cashBalance -= cost;
            const dossier = getOrCreateDossier(proposal.ticker, `${proposal.ticker} Corp.`);
            const newAsset: PortfolioAsset = {
                id: Date.now(), name: dossier.companyName, ticker: proposal.ticker,
                shares: proposal.shares, purchasePrice: finalAvgPrice,
                currentPrice: finalAvgPrice, yoc: (Math.random() * 2) + 1,
                convictionScore: dossier.aureliusConvictionScore,
            };
            state.portfolio.push(newAsset);
        } else if (proposal.action === 'CLOSE') {
            const proceeds = execution.totalCost;
            state.cashBalance += proceeds;
            state.portfolio = state.portfolio.filter(a => a.ticker !== proposal.ticker);
        } else if (proposal.action === 'LONG' || proposal.action === 'SHORT') {
            const newPosition: KaitoPosition = {
                id: proposal.id,
                ticker: proposal.ticker,
                direction: proposal.action,
                entryPrice: finalAvgPrice,
                currentPrice: finalAvgPrice,
                shares: proposal.shares,
                pnl: 0,
                tradePlan: (proposal as KaitoTradeDecision).tradePlan
            };
            state.kaito.openPositions.push(newPosition);
        } else if (proposal.action === 'CLOSE_TRADE') {
            const positionToClose = state.kaito.openPositions.find(p => p.ticker === proposal.ticker);
            if (positionToClose) {
                const pnl = (finalAvgPrice - positionToClose.entryPrice) * positionToClose.shares * (positionToClose.direction === 'LONG' ? 1 : -1);
                state.cashBalance += pnl;
                state.kaito.openPositions = state.kaito.openPositions.filter(p => p.ticker !== proposal.ticker);
                
                const dossier = state.dossiers[proposal.ticker];
                if(dossier) {
                    if (pnl > 0) dossier.kaitoSignalPerformance.wins++;
                    else dossier.kaitoSignalPerformance.losses++;
                }
            }
        }

        state.tradeLog.unshift(proposal);
        updateDossier(proposal);
        const notificationMsg = `Executed ${proposal.action} for ${proposal.shares} shares of ${proposal.ticker} at an average price of ${formatCurrency(finalAvgPrice, state.settings.currency)}.`;
        logSystemActivity(`Hermes: ${notificationMsg}`, true);
        createNotification(notificationMsg);
        
        // Remove from active executions
        state.hermes.activeExecutions = state.hermes.activeExecutions.filter(ex => ex.id !== execution.id);
        
        saveData();
        renderAll();
    }
}


// --- Initialization ---
function initializeApp() {
    try {
        ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    } catch (e) {
        console.error("Failed to initialize AI. Is API_KEY set?", e);
        showToast("FATAL: AI System could not be initialized. API_KEY may be missing.", "error");
    }

    loadSettings();
    loadData();
    initializeAppEventListeners();
    hermesNexus = new HermesNexus();
    hermesNexus.start();
    renderAll();
    logSystemActivity('A.O.K. System Initialized.');
    
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js')
            .then(registration => console.log('ServiceWorker registration successful with scope: ', registration.scope))
            .catch(err => console.log('ServiceWorker registration failed: ', err));
    }
    
    if (state.isLoopActive) {
        startCognitiveLoop();
    } else {
        renderSystemStatus();
    }
}

function initializeAppEventListeners() {
    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const target = e.currentTarget as HTMLElement;
            const viewId = target.getAttribute('data-view');
            if (viewId) navigateTo(viewId);
        });
    });

    if (thesisForm) thesisForm.addEventListener('submit', handleAureliusManualAnalysis);
    if (portfolioContent) portfolioContent.addEventListener('click', handlePortfolioActions);
    if (dashboardProposals) dashboardProposals.addEventListener('click', handleProposalAction);
    if (kaitoProposalsEl) kaitoProposalsEl.addEventListener('click', handleProposalAction);
    if (kaitoView) kaitoView.addEventListener('click', handleKaitoSelection);
    if (strategicCommandContent) strategicCommandContent.addEventListener('click', handleMandateChange);
    if (dossierListPanel) dossierListPanel.addEventListener('click', handleDossierSelection);
    if (watchlistForm) watchlistForm.addEventListener('submit', handleAddWatchlistTicker);
    if (watchlistList) watchlistList.addEventListener('click', handleRemoveWatchlistTicker);
    if (scanWatchlistBtn) scanWatchlistBtn.addEventListener('click', handleScanWatchlist);
    if (settingsCurrencySelect) settingsCurrencySelect.addEventListener('change', handleCurrencyChange);
    if (themeToggleCheckbox) themeToggleCheckbox.addEventListener('change', handleThemeChange);
    if (autonomousModeToggle) autonomousModeToggle.addEventListener('change', handleToggleAutonomousMode);
    if (exportDataBtn) exportDataBtn.addEventListener('click', handleExportData);
    if (clearDataBtn) clearDataBtn.addEventListener('click', handleClearData);
    
    // Chat Modal Listeners
    if (chatModalBackdrop) chatModalBackdrop.addEventListener('click', closeChatModal);
    if (chatModalCloseBtn) chatModalCloseBtn.addEventListener('click', closeChatModal);
    if (chatForm) chatForm.addEventListener('submit', handleSendMessage);
    if (thesisResultsContent) thesisResultsContent.addEventListener('click', handleThesisClick);
    if (tradeLogContent) tradeLogContent.addEventListener('click', handleThesisClick);
    
    // New Listeners
    if (notificationBell) notificationBell.addEventListener('click', toggleNotificationPanel);
    if (cashAdjustmentForm) cashAdjustmentForm.addEventListener('submit', handleCashAdjustment);
    if (manualTradeForm) manualTradeForm.addEventListener('submit', handleManualTrade);
    if (strategyRunnerForm) strategyRunnerForm.addEventListener('submit', handleStrategyRunnerForm);
}

function renderAll() {
    renderPortfolio();
    renderDashboard();
    renderTradeLog();
    renderOnyxView();
    renderKaitoView();
    renderDossierView();
    renderOrderExecutionStatus();
    renderNotificationIndicator();
    renderStrategyRunnerView();
    applyRiskBasedTheme(state.onyx.riskScore);
}


// --- Event Handlers ---
function navigateTo(viewId: string) {
    if (viewId !== 'dossiers-view' && state.dossierChart) {
        state.dossierChart.remove();
        state.dossierChart = null;
    }
     if (viewId !== 'dashboard-view' && state.equityChart) {
        state.equityChart.remove();
        state.equityChart = null;
    }
    if (viewId !== 'kaito-view' && state.kaito.chart) {
        state.kaito.chart.remove();
        state.kaito.chart = null;
        state.kaito.selectedTicker = null;
    }
    
    if (notificationPanel && !notificationPanel.classList.contains('hidden')) {
        notificationPanel.classList.add('hidden');
    }

    const targetNavItem = document.querySelector(`.nav-item[data-view="${viewId}"]`);
    if (targetNavItem) {
        navItems.forEach(nav => nav.classList.remove('active'));
        targetNavItem.classList.add('active');
        views.forEach(view => view.id === `${viewId}` ? view.classList.remove('hidden') : view.classList.add('hidden'));
    }
    
    if (viewId === 'dashboard-view') {
        renderEquityChart();
    }
    if (viewId === 'kaito-view') {
        renderKaitoChart();
    }
}

// --- Manual Analysis Workflow ---
async function handleAureliusManualAnalysis(e: Event) {
    e.preventDefault();
    if (state.isAiWorking) {
        showToast("An AI agent is already working. Please wait.", "error");
        return;
    }
    const ticker = tickerInput.value.trim().toUpperCase();
    if (!ticker) return;
    
    hermesNexus.addTrackedTicker(ticker);
    setAiWorking(true, `Aurelius: Analyzing ${ticker}...`);
    setLoadingState(thesisResultsContent);
    state.currentAureliusAnalysis = null;
    
    try {
        const analysisResult = await performPurchaseAnalysis(ticker);
        state.currentAureliusAnalysis = analysisResult;
        updateDossier(analysisResult.fullReport);
        renderAnalysisResult(analysisResult);
        showToast(`Aurelius has completed its analysis for ${ticker}.`, 'success');
    } catch (error) {
        console.error('Error in manual analysis:', error);
        const errorMessage = error instanceof Error ? error.message : "An API error occurred. Aurelius was unable to complete the analysis.";
        thesisResultsContent.innerHTML = `<p class="placeholder">${errorMessage}</p>`;
        showToast(errorMessage, "error");
    } finally {
        setAiWorking(false);
        tickerInput.value = '';
        renderDossierView();
    }
}


async function handlePortfolioActions(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const button = target.closest('button[data-action="reanalyze"]');

    if (button && !button.hasAttribute('disabled')) {
        if (state.isAiWorking) {
            showToast("An AI agent is already working. Please wait.", "error");
            return;
        }
        const ticker = button.getAttribute('data-ticker');
        const assetId = parseInt(button.getAttribute('data-id') || '0', 10);
        if (!ticker || !assetId) return;
        
        setAiWorking(true, `Aurelius: Re-analyzing ${ticker}...`);
        button.innerHTML = `<div class="spinner"></div><span>Analyzing...</span>`;
        
        try {
            const decision = await performHoldingsReview(ticker);
            updateDossier(decision);
             if (decision.action === 'CLOSE') {
                const assetToClose = state.portfolio.find(a => a.id === assetId);
                if (assetToClose) {
                    decision.shares = assetToClose.shares;
                    state.proposals.push(decision);
                    const proposalMsg = `Aurelius proposes closing position in ${ticker}.`;
                    showToast(proposalMsg, 'success');
                    logSystemActivity(proposalMsg);
                    createNotification(proposalMsg);
                }
            } else {
                 showToast(`Aurelius recommends HOLD for ${ticker}. Thesis remains intact.`, 'success');
                 logSystemActivity(`Aurelius reviewed ${ticker}, recommends HOLD.`);
            }
            saveData();
            renderAll();
        } catch (error) {
             console.error('Error re-analyzing position:', error);
             showToast(error instanceof Error ? error.message : "API error during re-analysis.", "error");
        } finally {
            setAiWorking(false);
            // Re-render to ensure button state is correct if it still exists
            renderPortfolio();
        }
    }
}

// --- Watchlist Handlers ---
function handleAddWatchlistTicker(e: Event) {
    e.preventDefault();
    const ticker = watchlistTickerInput.value.trim().toUpperCase();
    if (!ticker) return;

    if (state.watchlist.includes(ticker)) {
        showToast(`${ticker} is already on your watchlist.`, "error");
        watchlistTickerInput.value = '';
        return;
    }

    state.watchlist.push(ticker);
    hermesNexus.addTrackedTicker(ticker);
    logSystemActivity(`User added ${ticker} to watchlist.`);
    saveData();
    renderWatchlist();
    watchlistTickerInput.value = '';
}

function handleRemoveWatchlistTicker(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>('.watchlist-remove-btn');
    if (!button) return;

    const ticker = button.dataset.ticker;
    if (ticker) {
        state.watchlist = state.watchlist.filter(t => t !== ticker);
        logSystemActivity(`User removed ${ticker} from watchlist.`);
        saveData();
        renderWatchlist();
    }
}

async function handleScanWatchlist() {
    if (state.isAiWorking) {
        showToast("An AI agent is already working. Please wait.", "error");
        return;
    }
    if (state.watchlist.length === 0) {
        showToast("Your watchlist is empty. Add a ticker to scan.", "error");
        return;
    }

    logSystemActivity(`User initiated scan on watchlist.`, true);
    showToast(`Cyrus is now analyzing your watchlist.`, 'success');
    
    try {
        await runCyrusScreener(state.watchlist); // This now sets the AI working state
        await scanMarketForOpportunities('AURELIUS');
        await sleep(61000); // Respect rate limit
        await scanMarketForOpportunities('KAITO');
    } catch (error) {
        console.error("Error during manual watchlist scan:", error);
        showToast("An error occurred during the watchlist scan.", "error");
    } finally {
        setAiWorking(false);
        logSystemActivity(`Watchlist scan complete.`);
    }
}

// --- Autonomous Agent Workflow ---
function handleToggleAutonomousMode(e: Event) {
    const isChecked = (e.target as HTMLInputElement).checked;
    if (isChecked) {
        startCognitiveLoop();
        showToast("Autonomous agents are now active.", "success");
    } else {
        stopCognitiveLoop();
        showToast("Autonomous mode deactivated.", "success");
    }
}

function startCognitiveLoop() {
    if (state.activeLoopTimeoutId) {
        clearTimeout(state.activeLoopTimeoutId);
    }
    state.isLoopActive = true;
    saveSettings();
    sidebarIndicator.classList.remove('hidden');
    logSystemActivity('Autonomous mode activated.', true);
    // Use a timeout to avoid calling runCognitiveLoop directly in the event handler
    setTimeout(runCognitiveLoop, 0); 
}

function stopCognitiveLoop() {
    sidebarIndicator.classList.add('hidden');
    state.isLoopActive = false;
    saveSettings();
    logSystemActivity('Autonomous mode deactivated.', true);
    if (state.activeLoopTimeoutId) {
        clearTimeout(state.activeLoopTimeoutId);
        state.activeLoopTimeoutId = null;
    }
    if (state.countdownIntervalId) {
        clearInterval(state.countdownIntervalId);
        state.countdownIntervalId = null;
    }
    setAiWorking(false);
    renderSystemStatus();
}

async function runCognitiveLoop() {
    if (!state.isLoopActive) {
        stopCognitiveLoop();
        return;
    }
    
    if (state.isAiWorking) {
        const busyMessage = "Loop paused: Manual task running. Retrying in 3 mins.";
        logSystemActivity(busyMessage);
        state.activeLoopTimeoutId = window.setTimeout(runCognitiveLoop, 180000); // Check again in 3 mins
        state.nextLoopExecutionTime = Date.now() + 180000;
        renderSystemStatus();
        return;
    }

    setAiWorking(true, 'Running cognitive cycle...');

    try {
        // 1. STRATEGIST: Determine the overall strategy for this cycle.
        await runStrategistAnalysis();
        await sleep(61000); // Increased pause to respect rate limits

        // 2. CYRUS: Screen the market for opportunities based on the mandate
        await runCyrusScreener();
        state.cyrus.screenedTickers.forEach(t => hermesNexus.addTrackedTicker(t));
        await sleep(61000); // Increased pause to respect rate limits


        // 3. Build task queue based on the mandate
        const mandate = state.strategicMandate.current;
        const taskQueue: AgentTask[] = [];

        if (mandate === 'AGGRESSIVE_GROWTH') {
            taskQueue.push('ONYX_HEDGE', 'AURELIUS_SCAN', 'KAITO_SCAN_MONITOR', 'AURELIUS_MONITOR');
        } else if (mandate === 'BALANCED_OPERATION') {
            taskQueue.push('ONYX_HEDGE', 'AURELIUS_SCAN', 'AURELIUS_MONITOR', 'KAITO_SCAN_MONITOR');
        } else if (mandate === 'CAPITAL_PRESERVATION') {
            taskQueue.push('ONYX_HEDGE', 'AURELIUS_MONITOR', 'KAITO_SCAN_MONITOR'); // Kaito can look for shorts
        }

        // 4. Execute tasks in the queue
        for (const task of taskQueue) {
            setAiWorking(true, `Agent Task: ${task.replace(/_/g, ' ')}`); 
            switch (task) {
                case 'AURELIUS_SCAN':
                    await scanMarketForOpportunities('AURELIUS');
                    break;
                case 'AURELIUS_MONITOR':
                    await monitorExistingHoldings();
                    break;
                case 'ONYX_HEDGE':
                    await runOnyxCognitiveLoop();
                    break;
                case 'KAITO_SCAN_MONITOR':
                    await scanMarketForOpportunities('KAITO');
                    await monitorKaitoPositions();
                    break;
            }
            logSystemActivity(`Task ${task} completed.`);
            renderAll();
            saveData();
            await sleep(61000); // Increased pause between agents to avoid rate limits
        }
        
    } catch (error) {
        const errorMessage = `Cognitive loop error.`;
        console.error(`${errorMessage}:`, error);
        showToast(`${errorMessage} Check console.`, "error");
        logSystemActivity(errorMessage, true);
        
    } finally {
        setAiWorking(false);
        if (state.isLoopActive) {
            const loopInterval = 7200000; // 120 minutes
            state.activeLoopTimeoutId = window.setTimeout(runCognitiveLoop, loopInterval);
            state.nextLoopExecutionTime = Date.now() + loopInterval;
            renderSystemStatus();
        }
    }
}


async function runStrategistAnalysis() {
    if (state.strategicMandate.isUserOverride) {
        logSystemActivity(`Strategist: Skipping AI analysis due to user mandate.`);
        return;
    }
    
    logSystemActivity('Strategist: Analyzing environment to set mandate.');
    setAiWorking(true, 'Strategist: Setting system-wide mandate...');

    const systemInstruction = `You are "The Strategist," the meta-cognition layer for an AI investment system. Your job is to analyze the market risk score to set ONE of three strategic mandates for the entire system.
The mandates are:
1.  **AGGRESSIVE_GROWTH**: High-risk, high-reward. Market risk seems low or manageable (risk score < 40). Prioritize finding new investments.
2.  **BALANCED_OPERATION**: The default state. Normal market conditions (risk score 40-70). Balance finding new opportunities with managing the existing portfolio.
3.  **CAPITAL_PRESERVATION**: Defensive mode. Market risk is high (risk score > 70). Halt new long-term investment searches. Focus ONLY on risk management, monitoring existing positions, and potentially find short-selling opportunities.
Analyze the provided risk score and return a single, valid JSON object with your decision:
{
  "strategicMandate": "Your chosen mandate (AGGRESSIVE_GROWTH, BALANCED_OPERATION, or CAPITAL_PRESERVATION)",
  "rationale": "A concise, single-sentence explanation for your choice, mentioning the risk score."
}`;

    const prompt = `Analyze the current portfolio risk score of ${state.onyx.riskScore} and set the strategic mandate.`;

    try {
        const response = await generateContentWithRetry({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { systemInstruction },
        });

        const jsonString = extractJsonFromString(response.text);
        const analysisRaw = JSON.parse(jsonString);

        if (state.strategicMandate.current !== analysisRaw.strategicMandate) {
            createNotification(`Strategist changed mandate to ${analysisRaw.strategicMandate.replace(/_/g, ' ')}.`);
        }
        state.strategicMandate.current = analysisRaw.strategicMandate;
        state.strategicMandate.rationale = analysisRaw.rationale;
        
        logSystemActivity(`Strategist set mandate to: ${state.strategicMandate.current}.`, true);

    } catch(error) {
        console.error("Strategist AI Error:", error);
        logSystemActivity(`Strategist AI failed. Reverting to BALANCED_OPERATION.`);
        state.strategicMandate.current = 'BALANCED_OPERATION';
        state.strategicMandate.rationale = 'Strategist AI failed. Defaulting to Balanced Operation.';
    }
}

async function runCyrusScreener(tickers?: string[]) {
    if (tickers && tickers.length > 0) {
        logSystemActivity('Cyrus: Screening user-defined watchlist.');
        setAiWorking(true, 'Cyrus: Screening the watchlist...');
        state.cyrus.rationale = `Screening based on ${tickers.length} ticker(s) from user's watchlist.`;
        state.cyrus.screenedTickers = tickers;
        state.cyrus.screenedTickers.forEach(t => hermesNexus.addTrackedTicker(t));
        renderMarketScreener();
        return;
    }

    logSystemActivity('Cyrus: Scanning market for opportunities based on mandate.');
    setAiWorking(true, 'Cyrus: Screening the market...');

    const mandate = state.strategicMandate.current;
    let screenerPrompt = '';

    switch (mandate) {
        case 'AGGRESSIVE_GROWTH':
            screenerPrompt = 'Use Google Search to find 2 US-listed stocks in emerging, high-growth sectors like AI, biotech, or renewable energy that have had significant positive news or product breakthroughs in the last month.';
            break;
        case 'BALANCED_OPERATION':
            screenerPrompt = 'Use Google Search to find 2 large-cap, US-listed "blue-chip" stocks that are currently considered undervalued by analysts or are showing strong fundamentals despite recent market pullbacks.';
            break;
        case 'CAPITAL_PRESERVATION':
            screenerPrompt = 'Use Google Search to find 2 US-listed stocks that are showing signs of weakness, have had recent negative news, or are considered overvalued and might be potential short-selling candidates.';
            break;
    }
    
    const systemInstruction = `You are "Cyrus," a proactive AI market screener. Your job is to use Google Search to find tickers that match the user's request.
Return a single, valid JSON object with your findings:
{
  "rationale": "A concise, single-sentence explanation for your choices, summarizing the theme you searched for.",
  "tickers": ["A list of the ticker symbols you found, e.g., 'AAPL', 'MSFT']
}`;

    try {
        const response = await generateContentWithRetry({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: screenerPrompt }] }],
            config: { systemInstruction, tools: [{googleSearch: {}}] },
        });

        const jsonString = extractJsonFromString(response.text);
        const analysisRaw = JSON.parse(jsonString);
        
        state.cyrus.rationale = analysisRaw.rationale;
        state.cyrus.screenedTickers = analysisRaw.tickers;
        
        logSystemActivity(`Cyrus screened tickers: ${analysisRaw.tickers.join(', ')}.`, true);

    } catch(error) {
        console.error("Cyrus AI Screener Error:", error);
        logSystemActivity(`Cyrus AI failed. Unable to generate new opportunities.`);
        state.cyrus.rationale = 'Cyrus AI failed to screen the market.';
        state.cyrus.screenedTickers = [];
    }
    renderMarketScreener();
}


async function scanMarketForOpportunities(agent: 'AURELIUS' | 'KAITO') {
    if (agent === 'AURELIUS' && state.strategicMandate.current === 'CAPITAL_PRESERVATION') {
        logSystemActivity('Aurelius: Scan skipped due to CAPITAL PRESERVATION mandate.');
        return;
    }
    logSystemActivity(`${agent}: Scanning market based on Cyrus's findings.`);
    
    const tickersToScan = state.cyrus.screenedTickers;
    if (!tickersToScan || tickersToScan.length === 0) {
        logSystemActivity(`${agent}: No tickers provided by Cyrus to scan.`);
        return;
    }

    // Scan one ticker per cycle to simulate focus
    const ticker = tickersToScan[Math.floor(Math.random() * tickersToScan.length)];

    if (agent === 'AURELIUS') {
        if (state.proposals.some(p => p.ticker === ticker) || state.portfolio.some(a => a.ticker === ticker)) return;

        logSystemActivity(`Aurelius: Analyzing ${ticker}...`);
        try {
            const analysisResult = await performPurchaseAnalysis(ticker);
            updateDossier(analysisResult.fullReport);
            if (analysisResult.decision === 'OPEN') {
                 const shareCount = calculateSharesForPurchase(analysisResult.fullReport.decisionPrice);
                 const cost = shareCount * analysisResult.fullReport.decisionPrice;
                 if (shareCount > 0 && state.cashBalance >= cost) {
                    analysisResult.fullReport.shares = shareCount;
                    const riskPoint = analysisResult.fullReport.reasoningPoints.find(p => p.id === 'risk_1') 
                                        || analysisResult.fullReport.reasoningPoints[analysisResult.fullReport.reasoningPoints.length - 1];
                    if (riskPoint) {
                        riskPoint.content += `\nPosition size of ${shareCount} shares is calculated based on the 10% portfolio rule and available cash.`;
                    }
                    state.proposals.push(analysisResult.fullReport);
                    const proposalMsg = `Aurelius: Proposed OPEN for ${ticker}.`;
                    logSystemActivity(proposalMsg);
                    createNotification(proposalMsg);
                 } else {
                    logSystemActivity(`Aurelius: Found value in ${ticker} but insufficient cash.`);
                 }
            } else {
                logSystemActivity(`Aurelius: Passed on ${ticker}. Thesis not met.`);
            }
        } catch (error) {
            console.error(`Error during Aurelius opportunity scan for ${ticker}:`, error);
        }
    } else { // KAITO
        if (state.kaito.proposals.some(p => p.ticker === ticker) || state.kaito.openPositions.some(p => p.ticker === ticker)) return;

        logSystemActivity(`Kaito: Scanning ${ticker} for momentum.`);
        try {
            const result = await performKaitoAnalysis(ticker);
            if (result.decision !== 'PASS' && result.fullReport) {
                updateDossier(result.fullReport);
                state.kaito.proposals.push(result.fullReport);
                const proposalMsg = `Kaito: Proposed ${result.decision} for ${ticker}.`;
                logSystemActivity(proposalMsg);
                createNotification(proposalMsg);
            } else {
                const passReport: KaitoTradeDecision = { id: Date.now(), timestamp: new Date().toISOString(), action: 'CLOSE_TRADE', ticker: ticker, decisionPrice: 0, shares: 0, tradePlan: { entry: 0, stopLoss: 0, takeProfit: 0, confidence: 'LOW', reasoning: 'PASS' }, keyFindings: `No clear momentum signal found for ${ticker}.` };
                updateDossier(passReport);
            }
        } catch (error) {
            console.error(`Error during Kaito scan for ${ticker}:`, error);
        }
    }
    saveData();
}

async function monitorExistingHoldings() {
    logSystemActivity('Aurelius: Reviewing existing portfolio holdings.');
    if (state.portfolio.length === 0) {
        logSystemActivity('Aurelius: Portfolio is empty, nothing to monitor.');
        return;
    }
    
    if (state.lastMonitoredPortfolioIndex >= state.portfolio.length) {
        state.lastMonitoredPortfolioIndex = 0;
    }
    
    const asset = state.portfolio[state.lastMonitoredPortfolioIndex];
    if (asset && !state.proposals.some(p => p.ticker === asset.ticker && p.action === 'CLOSE')) {
        try {
            logSystemActivity(`Aurelius: Re-analyzing holding ${asset.ticker}.`);
            const decision = await performHoldingsReview(asset.ticker);
            updateDossier(decision);
            if (decision.action === 'CLOSE') {
                decision.shares = asset.shares;
                state.proposals.push(decision);
                const proposalMsg = `Aurelius: Proposed CLOSE for ${asset.ticker}.`;
                logSystemActivity(proposalMsg);
                createNotification(proposalMsg);
            } else {
                logSystemActivity(`Aurelius: Thesis for ${asset.ticker} remains intact.`);
            }
        } catch (error) {
            console.error(`Error monitoring holding ${asset.ticker}:`, error);
            showToast(`API Error monitoring ${asset.ticker}`, "error");
        }
    }

    state.lastMonitoredPortfolioIndex++;
    saveData();
}

async function fetchYieldCurveData(): Promise<YieldCurvePoint[]> {
    try {
        // Fetch the latest 15 entries which should cover all maturities for the most recent day.
        const endpoint = 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/yield_curve_rates?sort=-record_date&page[size]=15';
        const response = await fetch(endpoint);
        if (!response.ok) {
            throw new Error(`Yield curve API request failed with status ${response.status}`);
        }
        const result = await response.json();

        if (result.data && result.data.length > 0) {
            const latestDate = result.data[0].record_date;
            logSystemActivity(`Onyx: Fetched Treasury yield curve for ${latestDate}.`);
            
            // The API returns an array of objects, each for a different maturity.
            return result.data.map((item: any) => ({
                maturity: item.yield_curve_bucket_desc,
                rate: item.yield_curve_rate_amt
            }));
        }
        return [];
    } catch (error) {
        console.error("Error fetching yield curve data:", error);
        logSystemActivity("Onyx failed to fetch Treasury yield curve data.");
        showToast("Onyx was unable to fetch live yield curve data.", "error");
        return []; // Return empty array on failure
    }
}


async function runOnyxCognitiveLoop() {
    logSystemActivity('Onyx: Analyzing market environment for risks.');

    // Fetch yield curve data from the new source
    const yieldCurveData = await fetchYieldCurveData();
    state.onyx.yieldCurveData = yieldCurveData;
    renderOnyxView(); // Render the table as soon as data is fetched

    const yieldCurveString = yieldCurveData.length > 0
        ? `Here is the latest U.S. Treasury Yield Curve data (Maturity: Rate%): ${yieldCurveData.map(p => `${p.maturity}: ${p.rate}%`).join(', ')}.`
        : "Yield curve data could not be fetched.";

    const systemInstruction = `You are "Onyx," a sophisticated AI risk management agent.
Your tasks are:
1.  **Analyze**: Use Google Search for general macroeconomic/geopolitical news. CRITICALLY, you must also analyze the provided quantitative U.S. Treasury Yield Curve data. An inverted yield curve (where short-term rates are higher than long-term rates, e.g., '2 Yr' is higher than '10 Yr') is a strong historical predictor of economic recession and indicates high risk.
2.  **Narrate**: Generate a concise "Risk Narrative" explaining the key threats. You MUST state whether the yield curve is normal, flat, or inverted, and explain its implication.
3.  **Score**: Calculate a "Portfolio Risk Score" from 0 (no risk) to 100 (extreme risk) based on your holistic analysis, giving significant weight to the yield curve shape.
4.  **Hedge**: Propose a set of hedging instruments (e.g., "SPY PUT", "VIX CALL") to protect the portfolio. If the risk score is low (< 30), you may propose an empty list of hedges.

Your entire response MUST BE a single, valid JSON object with this structure:
{
  "riskNarrative": "Your concise explanation of current market risks, referencing the yield curve.",
  "portfolioRiskScore": <A number from 0 to 100>,
  "hedges": [
    { "instrument": "e.g., SPY PUT", "quantity": 10, "rationale": "To hedge against broad market downturn." }
  ]
}`;
    
    const prompt = `Perform a full risk analysis of the current market environment. ${yieldCurveString}`;

    try {
        const response = await generateContentWithRetry({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { systemInstruction, tools: [{googleSearch: {}}] }
        });

        const jsonString = extractJsonFromString(response.text);
        const analysisJSON = JSON.parse(jsonString);

        state.onyx.riskNarrative = analysisJSON.riskNarrative;
        state.onyx.riskScore = analysisJSON.portfolioRiskScore;
        logSystemActivity(`Onyx: New risk score is ${state.onyx.riskScore}.`);
        applyRiskBasedTheme(state.onyx.riskScore);
        
        const newHedges = analysisJSON.hedges as Omit<OnyxHedge, 'id' | 'status'>[];
        logSystemActivity(`Onyx: Proposing ${newHedges.length} new hedges.`);
        if (newHedges.length > 0) {
            createNotification(`Onyx has proposed ${newHedges.length} new hedge(s).`);
        }
        state.onyx.activeHedges = newHedges.map(h => ({
            ...h,
            id: `hedge-${Date.now()}-${Math.random()}`,
            status: 'Active'
        }));
        
        const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
        state.onyx.sources = groundingChunks ? groundingChunks.map((chunk: GroundingChunk) => ({
            title: chunk.web?.title || chunk.web?.uri || 'Source',
            uri: chunk.web?.uri || '#',
        })) : [];

        saveData();
    } catch (error) {
        console.error("Onyx Cognitive Loop Error:", error);
        state.onyx.riskNarrative = "An error occurred during risk analysis. The system may be operating on stale data.";
        showToast("Onyx Cognitive Loop Error.", "error");
    }
}

async function monitorKaitoPositions() {
    if(state.kaito.openPositions.length > 0) logSystemActivity('Kaito: Monitoring open positions for TP/SL.');
    for (const position of state.kaito.openPositions) {
        if (state.proposals.some(p => p.ticker === position.ticker)) continue;

        const marketData = hermesNexus.getMarketData(position.ticker);
        if (!marketData) continue;

        const currentPrice = marketData.price;
        const { stopLoss, takeProfit } = position.tradePlan;
        let closeReason: 'STOP_LOSS' | 'TAKE_PROFIT' | null = null;
        
        if (position.direction === 'LONG') {
            if (currentPrice <= stopLoss) closeReason = 'STOP_LOSS';
            else if (currentPrice >= takeProfit) closeReason = 'TAKE_PROFIT';
        } else { // SHORT
            if (currentPrice >= stopLoss) closeReason = 'STOP_LOSS';
            else if (currentPrice <= takeProfit) closeReason = 'TAKE_PROFIT';
        }

        if (closeReason) {
             const closeProposal: KaitoTradeDecision = {
                id: Date.now(),
                timestamp: new Date().toISOString(),
                action: 'CLOSE_TRADE',
                ticker: position.ticker,
                decisionPrice: currentPrice,
                shares: position.shares,
                tradePlan: {
                    ...position.tradePlan,
                    reasoning: `Position automatically closed due to ${closeReason.replace('_', ' ')} target being hit.`
                },
                keyFindings: `Trade closed automatically due to ${closeReason}.`
            };
            state.proposals.push(closeProposal);
            const proposalMsg = `Kaito: Position ${position.ticker} hit ${closeReason}. Proposed close.`;
            logSystemActivity(proposalMsg);
            createNotification(proposalMsg);
        }
    }

    saveData();
}


function handleProposalAction(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const button = target.closest('.proposal-button');
    if (!button) return;

    const action = button.getAttribute('data-action');
    const proposalId = parseInt(button.getAttribute('data-id') || '0', 10);
    
    let proposalIndex = state.proposals.findIndex(p => p.id === proposalId);
    let proposalSource: UnifiedTradeDecision[] = state.proposals;

    if (proposalIndex === -1) {
        proposalIndex = state.kaito.proposals.findIndex(p => p.id === proposalId);
        proposalSource = state.kaito.proposals;
    }
    
    if (proposalIndex === -1) return;

    const [proposal] = proposalSource.splice(proposalIndex, 1);

    if (action === 'approve') {
        const shares = proposal.shares || 0;
        if (shares > 0) {
            if (proposal.action === 'OPEN' || proposal.action === 'CLOSE') {
                 hermesNexus.executeTwapOrder(proposal, shares);
            } else {
                 // For now, Kaito's trades are still simpler market orders
                 hermesNexus.executeTwapOrder(proposal, shares); // using TWAP for now, can be swapped for market
            }
             showToast(`Execution for ${proposal.ticker} sent to Hermes Nexus.`, 'success');
             logSystemActivity(`User approved ${proposal.action} for ${proposal.ticker}.`);
        } else {
            showToast(`Proposal for ${proposal.ticker} has 0 shares. Cannot execute.`, 'error');
        }
    } else {
        showToast(`Proposal for ${proposal.ticker} rejected.`, 'success');
        logSystemActivity(`User rejected ${proposal.action} for ${proposal.ticker}.`);
    }

    saveData();
    renderAll();
}

function handleMandateChange(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const button = target.closest('.mandate-button');
    if (!button) return;

    const newMandate = button.getAttribute('data-mandate') as StrategicMandate;
    if (newMandate) {
        state.strategicMandate.current = newMandate;
        state.strategicMandate.isUserOverride = true;
        state.strategicMandate.rationale = 'User has manually set the strategic mandate.';
        const mandateMsg = `User override: Mandate set to ${newMandate}.`;
        logSystemActivity(mandateMsg, true);
        createNotification(mandateMsg);
        showToast(`Strategic Mandate set to: ${newMandate.replace(/_/g, ' ')}`, 'success');
        saveData();
        renderSystemStatus();
        renderStrategicCommand();
    }
}

function handleDossierSelection(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const item = target.closest('.dossier-list-item');
    if (!item) return;

    const ticker = item.getAttribute('data-ticker');
    if (ticker) {
        state.selectedDossier = ticker;
        renderDossierView();
    }
}

function handleKaitoSelection(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const item = target.closest<HTMLElement>('.kaito-selectable');
    if (!item) return;

    const ticker = item.dataset.ticker;
    const id = item.dataset.id;
    if (ticker && id) {
        state.kaito.selectedTicker = `${ticker}-${id}`;
        renderKaitoView();
    }
}

// --- Core AI Analysis Functions (Refactored) ---

async function performPurchaseAnalysis(ticker: string): Promise<AnalysisResult> {
    const systemInstruction = `You are "Aurelius," an advanced value investing AI. 
Your task is to perform a detailed analysis of a given company using Google Search.
Your final response MUST BE a single, valid JSON object with this structure:
{
  "companyName": "The full name of the company.",
  "ticker": "The stock ticker you analyzed.",
  "currentPrice": <number, the current stock price found in your search>,
  "reasoningPoints": [
    { "id": "quant_1", "title": "Valuation & Financials", "content": "A detailed summary of financial health based on your search. Include key metrics like P/E, revenue growth, and profit margins." },
    { "id": "qual_1", "title": "Competitive Moat", "content": "A comprehensive qualitative report on the company's durable competitive advantage (Moat)." },
    { "id": "qual_2", "title": "Management & Capital Allocation", "content": "An assessment of the leadership team's track record, alignment with shareholders, and capital allocation decisions." },
    { "id": "risk_1", "title": "Key Business Risks", "content": "An analysis of the primary risks facing the business and its industry." }
  ],
  "finalRecommendation": "Recommend 'OPEN' or 'HOLD' based on your holistic analysis.",
  "keyFindings": "A one-sentence summary of your most important conclusion from this analysis."
}`;
    const prompt = `Please provide a complete investment analysis for the company with the ticker: ${ticker}. Use Google Search to find all necessary information.`;

    const response = await generateContentWithRetry({
        model: "gemini-2.5-flash",
        contents: [{role: 'user', parts: [{text: prompt}]}],
        config: { systemInstruction, tools: [{googleSearch: {}}] },
    });

    const jsonString = extractJsonFromString(response.text);
    const analysisRaw = JSON.parse(jsonString);
    hermesNexus.addTrackedTicker(analysisRaw.ticker);


    const decision: AureliusTradeDecision = {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        action: analysisRaw.finalRecommendation,
        ticker: analysisRaw.ticker,
        decisionPrice: analysisRaw.currentPrice,
        reasoningPoints: analysisRaw.reasoningPoints,
        keyFindings: analysisRaw.keyFindings,
        sources: response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map((chunk: GroundingChunk) => ({
            title: chunk.web?.title || chunk.web?.uri || 'Source',
            uri: chunk.web?.uri || '#',
        })) || []
    };

    return {
        decision: analysisRaw.finalRecommendation,
        companyName: analysisRaw.companyName,
        fullReport: decision,
    };
}

async function performHoldingsReview(ticker: string): Promise<AureliusTradeDecision> {
    const dossier = state.dossiers[ticker];
    const previousSummary = dossier?.aureliusAnalysisHistory.slice(-1)[0]?.keyFindings || 'This is the first review.';

    const systemInstruction = `You are "Aurelius," re-evaluating an existing holding. 
**Previous Analysis Summary**: ${previousSummary}

Your task is to UPDATE this thesis. Use Google Search to find NEW financial data and news. Compare it against the previous findings.
Recommend 'CLOSE' ONLY if there's clear evidence the business's moat is permanently damaged or it has become grossly overvalued.
Otherwise, recommend 'HOLD'. Note any positive developments that INCREASE conviction. 
Respond with a single, valid JSON object:
{
  "companyName": "The full name of the company.",
  "ticker": "The stock ticker you analyzed.",
  "currentPrice": <number, the current stock price>,
  "reasoningPoints": [
    { "id": "update_1", "title": "Thesis Update & Changes", "content": "Summarize what has changed, confirmed, or deteriorated since the last review. Directly address the previous key findings." },
    { "id": "update_2", "title": "Current Financial Health", "content": "Provide an updated look at the company's financial state based on new information." }
  ],
  "finalRecommendation": "Recommend 'CLOSE' or 'HOLD'.",
  "keyFindings": "A one-sentence summary of your updated conclusion."
}`;
    const prompt = `Re-analyze the company with the ticker: ${ticker} to determine if a CLOSE or HOLD action is required. Consider your previous findings.`;

    const response = await generateContentWithRetry({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { systemInstruction, tools: [{googleSearch: {}}] },
    });

    const jsonString = extractJsonFromString(response.text);
    const analysisRaw = JSON.parse(jsonString);

    return {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        action: analysisRaw.finalRecommendation,
        ticker: analysisRaw.ticker,
        decisionPrice: analysisRaw.currentPrice,
        reasoningPoints: analysisRaw.reasoningPoints,
        keyFindings: analysisRaw.keyFindings,
        sources: response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map((chunk: GroundingChunk) => ({
            title: chunk.web?.title || chunk.web?.uri || 'Source',
            uri: chunk.web?.uri || '#',
        })) || []
    };
}

async function performKaitoAnalysis(ticker: string): Promise<KaitoAnalysisResult> {
    const marketData = hermesNexus.getMarketData(ticker);
    if (!marketData) {
         logSystemActivity(`Kaito: No market data for ${ticker}. Cannot analyze.`);
         return { decision: 'PASS', fullReport: null };
    }

    const systemInstruction = `You are "Kaito," a quantitative momentum trader. You analyze a stream of price and volume data to find short-term trading opportunities.
**Context**: A stream of recent price data is provided. Look for technical patterns like breakouts, moving average crossovers, or high relative volume.

If a strong signal exists, define a complete trade plan. Stop-loss should be tight. Take-profit should target a risk/reward ratio of at least 1.5.
Your final response MUST BE a single, valid JSON object:
{
  "tradeDirection": "LONG", "SHORT", or "PASS",
  "confidence": "HIGH", "MEDIUM", "LOW", or "NONE",
  "entryPrice": <number, based on current price>,
  "stopLoss": <number>,
  "takeProfit": <number>,
  "reasoning": "A concise, technical explanation for your decision based on the data patterns.",
  "keyFindings": "A one-sentence summary of the signal (e.g., 'Breakout above key resistance on high volume')."
}`;
    const prompt = `Analyze the current market data for ${ticker} for a momentum trade. Current price is ${marketData.price}.`;
    
    const response = await generateContentWithRetry({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { systemInstruction }, // NO GOOGLE SEARCH FOR KAITO
    });

    const jsonString = extractJsonFromString(response.text);
    const analysisRaw = JSON.parse(jsonString);

    if (analysisRaw.tradeDirection === 'PASS') {
        return { decision: 'PASS', fullReport: null };
    }

    const riskScore = state.onyx.riskScore;
    let riskPercentage = 0.01; // Default 1% risk
    let riskNarrative = `Position sized to risk 1% of total equity.`;
    if (riskScore > 70) {
        riskPercentage = 0.005; // 0.5% in high-risk
        riskNarrative = `Position size reduced to risk 0.5% of total equity due to HIGH market risk score of ${riskScore}.`
    } else if (riskScore > 40) {
        riskPercentage = 0.0075; // 0.75% in medium-risk
        riskNarrative = `Position size reduced to risk 0.75% of total equity due to MEDIUM market risk score of ${riskScore}.`
    }
    
    const kaitoPnl = state.kaito.openPositions.reduce((sum, pos) => sum + pos.pnl, 0);
    const aureliusValue = state.portfolio.reduce((sum, asset) => sum + asset.currentPrice * asset.shares, 0);
    const totalEquity = aureliusValue + state.cashBalance + kaitoPnl;
    const riskAmount = totalEquity * riskPercentage;
    const priceDifference = Math.abs(analysisRaw.entryPrice - analysisRaw.stopLoss);
    const shares = priceDifference > 0 ? Math.floor(riskAmount / priceDifference) : 0;
    
    if (shares === 0) {
        logSystemActivity(`Kaito: Analysis for ${ticker} resulted in 0 shares. Passing.`);
        return { decision: 'PASS', fullReport: null };
    }

    const decision: KaitoTradeDecision = {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        action: analysisRaw.tradeDirection,
        ticker: ticker,
        decisionPrice: marketData.price,
        shares: shares,
        tradePlan: {
            entry: analysisRaw.entryPrice,
            stopLoss: analysisRaw.stopLoss,
            takeProfit: analysisRaw.takeProfit,
            confidence: analysisRaw.confidence,
            reasoning: analysisRaw.reasoning + `\n\n**Risk Adjustment**: ${riskNarrative}`,
        },
        keyFindings: analysisRaw.keyFindings,
        sources: [] // No sources for Kaito's quant analysis
    };
    
    return { decision: analysisRaw.tradeDirection, fullReport: decision };
}


// --- Dossier System Functions ---
function getOrCreateDossier(ticker: string, companyName: string): CompanyDossier {
    if (!state.dossiers[ticker]) {
        state.dossiers[ticker] = {
            ticker,
            companyName: companyName,
            aureliusConvictionScore: 50,
            aureliusAnalysisHistory: [],
            kaitoSignalPerformance: { wins: 0, losses: 0 },
            kaitoAnalysisHistory: [],
        };
        logSystemActivity(`New knowledge dossier created for ${ticker}.`);
        hermesNexus.addTrackedTicker(ticker);
    }
    return state.dossiers[ticker];
}

function updateDossier(report: UnifiedTradeDecision) {
    let companyName = "Unknown";
    // This is a bit of a hack to get the company name, ideally it's always passed
    if ('reasoningPoints' in report && 'companyName' in (report as any)) {
         companyName = (report as any).companyName;
    } else {
        const existingDossier = state.dossiers[report.ticker];
        companyName = existingDossier ? existingDossier.companyName : `${report.ticker} Corp.`;
    }

    const dossier = getOrCreateDossier(report.ticker, companyName);
    if (companyName) dossier.companyName = companyName;


    if ('reasoningPoints' in report) { // Aurelius report
        dossier.aureliusAnalysisHistory.push(report);
        if (report.action === 'HOLD') {
            dossier.aureliusConvictionScore = Math.min(100, dossier.aureliusConvictionScore + 5); // Increase conviction
        } else if (report.action === 'CLOSE') {
            dossier.aureliusConvictionScore = Math.max(0, dossier.aureliusConvictionScore - 20); // Decrease conviction
        }
    } else if ('tradePlan' in report) { // Kaito report
        dossier.kaitoAnalysisHistory.push(report);
    }
    
    // update portfolio asset if it exists
    const assetInPortfolio = state.portfolio.find(a => a.ticker === report.ticker);
    if(assetInPortfolio) {
        assetInPortfolio.convictionScore = dossier.aureliusConvictionScore;
    }

    saveData();
}

// --- Interactive Chat System ---

function handleThesisClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const challengeButton = target.closest<HTMLButtonElement>('.button-challenge');
    if(challengeButton) {
        const pointId = challengeButton.dataset.pointId;
        const analysisId = parseInt(challengeButton.dataset.analysisId || '0', 10);
        if (pointId && analysisId) {
            handleChallengePoint(analysisId, pointId);
        }
    }

    const amendButton = target.closest<HTMLButtonElement>('.amend-button');
    if(amendButton) {
        const messageId = parseInt(amendButton.dataset.messageId || '0', 10);
        if(messageId) {
            handleAmendThesis(messageId);
        }
    }
}

function handleChallengePoint(analysisId: number, pointId: string) {
    if (!ai) {
        showToast("AI system is not available. Cannot start chat.", "error");
        return;
    }
    let analysis: AureliusTradeDecision | undefined | null = null;

    // Find the specific Aurelius analysis in the log, ignoring other trade types with potentially conflicting IDs.
    const fromLog = state.tradeLog.find(t => t.id === analysisId && 'reasoningPoints' in t);

    if (fromLog) {
        // The check `'reasoningPoints' in t` acts as a type guard, so `fromLog` is known to be an AureliusTradeDecision here.
        analysis = fromLog as AureliusTradeDecision;
    }

    if (!analysis && state.currentAureliusAnalysis?.fullReport.id === analysisId) {
        analysis = state.currentAureliusAnalysis.fullReport;
    }

    if (!analysis) {
        showToast("Could not find the Aurelius analysis to challenge.", "error");
        return;
    }

    const systemInstruction = `You are an expert financial analyst AI. The user is challenging a specific point from your previous analysis. Provide a clear, concise, and evidence-backed response to their question. Use Google Search if you need new information to answer.`;
    const chat = ai.chats.create({ model: 'gemini-2.5-flash', config: { systemInstruction, tools: [{ googleSearch: {} }] }});

    const challengedPoint = analysis.reasoningPoints.find(p => p.id === pointId);
    
    if (!challengedPoint) {
        showToast("Could not find the specific reasoning point to challenge.", "error");
        return;
    }

    state.activeChat = {
        isOpen: true,
        context: { analysis, pointId },
        messages: [{ id: Date.now(), role: 'ai', content: `You are challenging the point: **${challengedPoint.title}**. What is your specific question?` }],
        instance: chat,
    };
    renderChatModal();
}

async function handleSendMessage(e: Event) {
    e.preventDefault();
    if (!chatInput.value.trim() || !state.activeChat.instance) return;

    const userMessageContent = chatInput.value.trim();
    chatInput.value = '';
    
    state.activeChat.messages.push({ id: Date.now(), role: 'user', content: userMessageContent });
    
    // Add a thinking indicator message
    const aiMessageId = Date.now() + 1;
    state.activeChat.messages.push({ id: aiMessageId, role: 'ai', content: '', isThinking: true });
    renderChatModal();
    
    try {
        const responseStream = await state.activeChat.instance.sendMessageStream({ message: userMessageContent });
        
        let fullResponse = '';
        for await (const chunk of responseStream) {
            fullResponse += chunk.text;
            const aiMessage = state.activeChat.messages.find(m => m.id === aiMessageId);
            if (aiMessage) {
                aiMessage.content = fullResponse;
                renderChatModal(); // Re-render to show streamed text
            }
        }

        const finalAiMessage = state.activeChat.messages.find(m => m.id === aiMessageId);
        if (finalAiMessage) {
            finalAiMessage.isThinking = false;
        }

    } catch(error) {
        console.error("Chat error:", error);
        const aiMessage = state.activeChat.messages.find(m => m.id === aiMessageId);
        if (aiMessage) {
            aiMessage.content = "I'm sorry, an error occurred while processing your request.";
            aiMessage.isThinking = false;
        }
    } finally {
        renderChatModal(); // Final render
    }
}

function handleAmendThesis(messageId: number) {
    const { context, messages } = state.activeChat;
    if (!context) return;
    
    const messageToAmend = messages.find(m => m.id === messageId);
    if (!messageToAmend) return;

    const pointToUpdate = context.analysis.reasoningPoints.find(p => p.id === context.pointId);
    if (!pointToUpdate) return;
    
    pointToUpdate.isAmended = true;
    pointToUpdate.amendment = messageToAmend.content;
    
    if(!context.analysis.dialogueHistory) context.analysis.dialogueHistory = [];
    context.analysis.dialogueHistory.push(...messages);


    showToast("Thesis has been amended successfully.", "success");
    closeChatModal();
    
    // Re-render the view where the analysis is displayed
    if(state.currentAureliusAnalysis && state.currentAureliusAnalysis.fullReport.id === context.analysis.id) {
        renderAnalysisResult(state.currentAureliusAnalysis);
    }
    renderTradeLog();
    renderDossierView();
    saveData();
}

function closeChatModal() {
    state.activeChat = { isOpen: false, context: null, messages: [], instance: null };
    renderChatModal();
}


// --- Settings Handlers & Persistence ---
function handleCurrencyChange(e: Event) { state.settings.currency = (e.target as HTMLSelectElement).value; saveSettings(); renderAll(); }
function handleThemeChange(e: Event) { 
    state.settings.theme = (e.target as HTMLInputElement).checked ? 'dark' : 'light'; 
    applyTheme(); 
    saveSettings(); 
    if (state.selectedDossier) {
        renderDossierChart(state.selectedDossier);
    }
    if (document.getElementById('dashboard-view')?.offsetParent) {
        renderEquityChart();
    }
     if (document.getElementById('kaito-view')?.offsetParent) {
        renderKaitoChart();
    }
}

function handleExportData() {
    const dataToExport = { ...state, activeLoopTimeoutId: null, countdownIntervalId: null, hermes: {activeExecutions: []}, activeChat: null };
    const dataStr = JSON.stringify(dataToExport, null, 2);
    const blob = new Blob([dataStr], {type: "application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aok_system_data_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Data exported successfully.", "success");
}

function handleClearData() {
    if (confirm("WARNING: This will delete all your local data. Are you sure?")) {
        localStorage.clear();
        state.portfolio = [];
        state.tradeLog = [];
        state.proposals = [];
        state.dossiers = {};
        state.cashBalance = 100000;
        state.onyx = { riskScore: 0, riskNarrative: 'Risk analysis pending.', activeHedges: [], sources: [], yieldCurveData: [] };
        state.kaito = { openPositions: [], proposals: [], selectedTicker: null, chart: null };
        state.hermes = { activeExecutions: [], marketData: {} };
        state.strategicMandate = { current: 'BALANCED_OPERATION', rationale: 'System data cleared.', isUserOverride: false };
        state.cyrus = { screenedTickers: [], rationale: 'Screener has been reset.' };
        state.watchlist = [];
        state.lastMonitoredPortfolioIndex = 0;
        state.systemActivityLog = [];
        state.currentActivity = 'System Idle.';
        state.equityHistory = [];
        state.notifications = [];
        renderAll();
        showToast("All local data has been cleared.", "success");
    }
}

function saveSettings() { localStorage.setItem('aureliusSettings', JSON.stringify(state.settings)); }

function applyTheme() {
    document.body.dataset.theme = state.settings.theme;
    themeToggleCheckbox.checked = state.settings.theme === 'dark';
}

function loadSettings() {
    const savedSettings = localStorage.getItem('aureliusSettings');
    if (savedSettings) {
        try { state.settings = { ...state.settings, ...JSON.parse(savedSettings) }; }
        catch (e) { console.error("Could not parse settings", e); }
    }
    if (settingsCurrencySelect) settingsCurrencySelect.value = state.settings.currency;
    if (autonomousModeToggle) {
        state.isLoopActive = JSON.parse(localStorage.getItem('aureliusLoopActive') || 'true');
        autonomousModeToggle.checked = state.isLoopActive;
    }
    applyTheme();
}

function saveData() {
    const dataToSave = {
        portfolio: state.portfolio,
        tradeLog: state.tradeLog,
        proposals: state.proposals,
        dossiers: state.dossiers,
        cashBalance: state.cashBalance,
        onyx: state.onyx,
        kaito: { ...state.kaito, chart: null }, // Don't save chart instance
        cyrus: state.cyrus,
        watchlist: state.watchlist,
        strategicMandate: state.strategicMandate,
        lastMonitoredPortfolioIndex: state.lastMonitoredPortfolioIndex,
        systemActivityLog: state.systemActivityLog.slice(-50), // Keep last 50 logs
        equityHistory: state.equityHistory.slice(-365), // Keep last year of data
        notifications: state.notifications.slice(-30), // Keep last 30 notifications
    };
    localStorage.setItem('aureliusData', JSON.stringify(dataToSave));
    localStorage.setItem('aureliusLoopActive', JSON.stringify(state.isLoopActive));
}

function loadData() {
    const savedData = localStorage.getItem('aureliusData');
    if (savedData) {
        try {
            const parsed = JSON.parse(savedData);
            state.portfolio = parsed.portfolio || [];
            state.tradeLog = parsed.tradeLog || [];
            state.proposals = parsed.proposals || [];
            state.dossiers = parsed.dossiers || {};
            state.cashBalance = parsed.cashBalance || 100000;
            state.onyx = parsed.onyx || { riskScore: 0, riskNarrative: 'Risk analysis pending.', activeHedges: [], sources: [], yieldCurveData: [] };
            state.kaito = parsed.kaito ? { ...parsed.kaito, chart: null } : { openPositions: [], proposals: [], selectedTicker: null, chart: null };
            state.cyrus = parsed.cyrus || { screenedTickers: [], rationale: 'Screener is pending first scan.' };
            state.watchlist = parsed.watchlist || [];
            state.strategicMandate = parsed.strategicMandate || { current: 'BALANCED_OPERATION', rationale: 'System initialized.', isUserOverride: false };
            state.lastMonitoredPortfolioIndex = parsed.lastMonitoredPortfolioIndex || 0;
            state.systemActivityLog = parsed.systemActivityLog || [];
            state.equityHistory = parsed.equityHistory || [];
            state.notifications = parsed.notifications || [];
        } catch (e) { console.error("Failed to load data", e); }
    }
}


// --- Rendering Functions ---

function renderDashboard() {
    const aureliusValue = state.portfolio.reduce((sum, asset) => sum + asset.currentPrice * asset.shares, 0);
    const kaitoPnl = state.kaito.openPositions.reduce((sum, pos) => sum + pos.pnl, 0);
    const totalEquity = aureliusValue + state.cashBalance + kaitoPnl;

    dashboardTotalEquityMetric.textContent = formatCurrency(totalEquity, state.settings.currency);
    dashboardCashBalance.textContent = `Cash Balance: ${formatCurrency(state.cashBalance, state.settings.currency)}`;
    dashboardHoldingsCount.textContent = state.portfolio.length.toString();
    
    dashboardKaitoPnlMetric.textContent = formatCurrency(kaitoPnl, state.settings.currency);
    if(kaitoPnl >= 0) {
        dashboardKaitoPnlMetric.classList.add('positive');
        dashboardKaitoPnlMetric.classList.remove('negative');
    } else {
        dashboardKaitoPnlMetric.classList.add('negative');
        dashboardKaitoPnlMetric.classList.remove('positive');
    }
    
    dashboardOnyxHedgesMetric.textContent = state.onyx.activeHedges.length.toString();

    // Update equity history
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const lastEntry = state.equityHistory[state.equityHistory.length - 1];
    if (!lastEntry || lastEntry.time !== today) {
        state.equityHistory.push({ time: today, value: totalEquity });
        if (state.equityHistory.length > 365) {
            state.equityHistory.shift();
        }
    } else {
        lastEntry.value = totalEquity;
    }

    renderEquityChart();
    renderAllocationChart();

    renderProposals();
    renderSystemStatus();
    renderStrategicCommand();
    renderMarketScreener();
    renderWatchlist();
    renderOrderExecutionStatus();
}

function renderProposals() {
    const allProposals = [...state.proposals, ...state.kaito.proposals];
    if (allProposals.length === 0) {
        dashboardProposals.innerHTML = `<p class="placeholder">No active proposals. Enable autonomous mode to find opportunities.</p>`;
        return;
    }

    dashboardProposals.innerHTML = allProposals.map(p => `
        <div class="proposal-card">
            <div class="proposal-info">
                 <span class="log-action ${p.action.toLowerCase()}">${p.action.replace('_', ' ')}</span>
                 <div>
                    <div class="proposal-reasoning">
                       <strong>${p.ticker}</strong>: ${p.shares ? p.shares + ' shares' : ''} at ~${formatCurrency(p.decisionPrice || 0, state.settings.currency)}
                    </div>
                 </div>
            </div>
            <div class="proposal-actions">
                <button class="proposal-button approve" data-action="approve" data-id="${p.id}">Approve</button>
                <button class="proposal-button reject" data-action="reject" data-id="${p.id}">Reject</button>
            </div>
        </div>
    `).join('');
}

function renderOrderExecutionStatus() {
    if (!orderExecutionContent) return;
    if (state.hermes.activeExecutions.length === 0) {
        orderExecutionContent.innerHTML = `<p class="placeholder">No orders currently executing.</p>`;
        return;
    }

    orderExecutionContent.innerHTML = state.hermes.activeExecutions.map(ex => {
        const { proposal, sharesExecuted, sharesToExecute, strategy } = ex;
        const progress = (sharesExecuted / sharesToExecute) * 100;
        const direction = ['OPEN', 'LONG', 'BUY', 'MANUAL_ADD'].includes(proposal.action) ? 'BUY' : 'SELL';

        return `
        <div class="execution-item">
            <div class="execution-header">
                <span class="execution-ticker">
                    <span class="direction-${direction.toLowerCase()}">${direction}</span> ${proposal.ticker}
                </span>
                <span class="execution-algo">${strategy}</span>
            </div>
            <div class="progress-bar-container">
                <div class="progress-bar" style="width: ${progress}%;"></div>
            </div>
            <div class="execution-details">
                <span>${sharesExecuted.toLocaleString()} / ${sharesToExecute.toLocaleString()} Shares</span>
                <span>${progress.toFixed(1)}%</span>
            </div>
        </div>
        `;
    }).join('');
}


function renderPortfolio() {
    if (state.portfolio.length === 0) {
        portfolioContent.innerHTML = `<p class="placeholder">Your portfolio is empty. Analyze a business to begin.</p>`;
        return;
    }

    const tableHtml = `<div class="card"><div class="table-container"><table class="portfolio-table"><thead><tr>
        <th>Company</th><th>Shares</th><th>Current Price</th><th>Market Value</th><th>Cost Basis</th><th>Unrealized P/L</th><th>Conviction</th><th class="actions">Actions</th>
        </tr></thead><tbody>
        ${state.portfolio.map(asset => `<tr>
            <td><div class="asset-name"><span>${asset.ticker}</span>${asset.name}</div></td>
            <td>${asset.shares.toLocaleString()}</td>
            <td>${formatCurrency(asset.currentPrice, state.settings.currency)}</td>
            <td>${formatCurrency(asset.currentPrice * asset.shares, state.settings.currency)}</td>
            <td>${formatCurrency(asset.purchasePrice * asset.shares, state.settings.currency)}</td>
            <td class="${(asset.currentPrice - asset.purchasePrice) >= 0 ? 'positive' : 'negative'}">${formatCurrency((asset.currentPrice - asset.purchasePrice) * asset.shares, state.settings.currency)}</td>
            <td><div class="conviction-meter" title="Aurelius Conviction: ${asset.convictionScore}"><div class="conviction-bar" style="width: ${asset.convictionScore}%;"></div><span>${asset.convictionScore}</span></div></td>
            <td class="actions"><button class="button-reanalyze" data-action="reanalyze" data-id="${asset.id}" data-ticker="${asset.ticker}" ${state.isAiWorking ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="currentColor" style="width:16px;height:16px;margin-right:0.5rem;"><path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"></path></svg><span>Re-analyze</span></button></td>
        </tr>`).join('')}
        </tbody></table></div></div>`;
    portfolioContent.innerHTML = tableHtml;
}


function renderTradeLog() {
    if (state.tradeLog.length === 0) {
        tradeLogContent.innerHTML = `<p class="placeholder">No investment decisions have been logged yet.</p>`;
        return;
    }

    tradeLogContent.innerHTML = state.tradeLog.map(log => {
         const priceInfo = `
            <div class="log-price-info">
                <span>Decision: ${formatCurrency(log.decisionPrice, state.settings.currency)}</span>
                <span class="final-price">Executed: ${log.executedPrice ? formatCurrency(log.executedPrice, state.settings.currency) : 'N/A'}</span>
            </div>
        `;
        const reasoningHtml = 'reasoningPoints' in log 
            ? renderReasoningPoints(log.reasoningPoints, log.id)
            : `<div class="analysis-section"><h4>Trade Plan</h4><pre>${log.tradePlan.reasoning}</pre></div>
               <div class="analysis-section"><h4>Execution Details</h4><pre>
<strong>Entry:</strong> ${formatCurrency(log.tradePlan.entry, state.settings.currency)}
<strong>Stop-Loss:</strong> ${formatCurrency(log.tradePlan.stopLoss, state.settings.currency)}
<strong>Take-Profit:</strong> ${formatCurrency(log.tradePlan.takeProfit, state.settings.currency)}
<strong>Confidence:</strong> ${log.tradePlan.confidence}
</pre></div>`;
        
        const sourcesHtml = log.sources && log.sources.length > 0
            ? `<div class="analysis-section"><h4>Analysis Sources</h4><div id="analysis-sources-content">${renderSources(log.sources)}</div></div>`
            : '';

        return `<div class="log-card">
            <div class="log-card-header">
                <div>
                    <span class="log-action ${log.action.toLowerCase()}">${log.action.replace(/_/g, ' ')}</span>
                    <span class="log-ticker">${log.ticker}</span>
                </div>
                ${priceInfo}
                <span class="log-timestamp">${new Date(log.timestamp).toLocaleString()}</span>
            </div>
            <div class="log-card-body">${reasoningHtml}${sourcesHtml}</div>
        </div>`;
    }).join('');
}


function renderAnalysisResult(analysis: AnalysisResult) {
    const { fullReport: decision } = analysis;
    const summaryClass = decision.action.toLowerCase();
    
    let summaryText = `Aurelius recommends: HOLD on ${decision.ticker}.`;
    if (decision.action === 'OPEN') summaryText = `Aurelius recommends: OPEN position in ${decision.ticker}.`;

    const sourcesHtml = decision.sources && decision.sources.length > 0 ? renderSources(decision.sources) : '<p class="placeholder-text">No sources provided for this analysis.</p>';

    thesisResultsContent.innerHTML = `
        <div class="decision-summary ${summaryClass}">${summaryText}</div>
        <div class="log-card" style="margin-top: 1rem; border-color: var(--accent-primary);">
             <div class="log-card-body">
                ${renderReasoningPoints(decision.reasoningPoints, decision.id)}
                <div class="analysis-section"><h4>Analysis Sources</h4><div id="analysis-sources-content">${sourcesHtml}</div></div>
            </div>
        </div>`;
}

function renderReasoningPoints(points: ReasoningPoint[], analysisId: number): string {
    return points.map(point => `
        <div class="reasoning-point">
            <div class="reasoning-point-header">
                <h5>${point.title}</h5>
                <button class="button-challenge" data-point-id="${point.id}" data-analysis-id="${analysisId}">Challenge</button>
            </div>
            <div class="reasoning-point-content">${point.content}</div>
            ${point.isAmended && point.amendment ? `<div class="amended-by-user"><strong>Amendment:</strong> ${point.amendment}</div>` : ''}
        </div>
    `).join('');
}


function renderKaitoAnalysisResult(analysis: KaitoAnalysisResult) {
    if (!analysis.fullReport) {
        kaitoProposalsEl.innerHTML = `<div class="decision-summary hold" style="border-color: var(--kaito-accent-primary); color: var(--kaito-accent-primary); background-color: var(--kaito-bg-secondary);">Kaito recommends: PASS on this ticker. No clear momentum signal.</div>`;
        return;
    }
    const { fullReport: decision } = analysis;
    const summaryClass = decision.action.toLowerCase();
    const sourcesHtml = decision.sources && decision.sources.length > 0 ? renderSources(decision.sources) : '<p class="placeholder-text">No sources provided for this analysis.</p>';

    const proposalHtml = `
        <div class="decision-summary ${summaryClass}" style="border-color: var(--kaito-accent-${summaryClass}); color: var(--kaito-accent-${summaryClass}); background-color: var(--kaito-bg-secondary);">Kaito recommends: ${decision.action} on ${decision.ticker}</div>
        <div class="log-card" style="margin-top: 1rem; border-color: var(--kaito-accent-primary); background-color: var(--kaito-bg-secondary);">
             <div class="log-card-body" style="grid-template-columns: 1fr;">
                <div class="analysis-section"><h4>Trade Plan</h4><pre>${decision.tradePlan.reasoning}</pre></div>
                <div class="analysis-section"><h4>Execution Details</h4><pre>
<strong>Shares:</strong> ${decision.shares}
<strong>Entry:</strong> ${formatCurrency(decision.tradePlan.entry, state.settings.currency)}
<strong>Stop-Loss:</strong> ${formatCurrency(decision.tradePlan.stopLoss, state.settings.currency)}
<strong>Take-Profit:</strong> ${formatCurrency(decision.tradePlan.takeProfit, state.settings.currency)}
<strong>Confidence:</strong> ${decision.tradePlan.confidence}
</pre></div>
                <div class="analysis-section"><h4>Analysis Sources</h4><div id="analysis-sources-content">${sourcesHtml}</div></div>
            </div>
        </div>`;
    kaitoProposalsEl.innerHTML = proposalHtml;
}

function renderKaitoView() {
    // Render Open Positions
    if(state.kaito.openPositions.length === 0) {
        kaitoOpenPositions.innerHTML = `<p class="placeholder">Kaito has no open speculative positions.</p>`;
    } else {
        kaitoOpenPositions.innerHTML = `<div class="table-container"><table class="positions-table">
            <thead><tr><th>Ticker</th><th>Direction</th><th>Shares</th><th>Entry Price</th><th>Current Price</th><th>Unrealized P/L</th></tr></thead>
            <tbody>
                ${state.kaito.openPositions.map(p => `
                    <tr class="kaito-selectable ${state.kaito.selectedTicker === `${p.ticker}-${p.id}` ? 'active' : ''}" data-ticker="${p.ticker}" data-id="${p.id}">
                        <td>${p.ticker}</td>
                        <td class="${p.direction === 'LONG' ? 'positive-bg' : 'negative-bg'}">${p.direction}</td>
                        <td>${p.shares}</td>
                        <td>${formatCurrency(p.entryPrice, state.settings.currency)}</td>
                        <td>${formatCurrency(p.currentPrice, state.settings.currency)}</td>
                        <td class="${p.pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}">${formatCurrency(p.pnl, state.settings.currency)}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table></div>`;
    }

    // Render Proposals
    if (state.kaito.proposals.length === 0) {
        kaitoProposalsEl.innerHTML = `<p class="placeholder">Kaito is not tracking any setups.</p>`;
    } else {
        kaitoProposalsEl.innerHTML = state.kaito.proposals.map(p => `
            <div class="proposal-card kaito-selectable ${state.kaito.selectedTicker === `${p.ticker}-${p.id}` ? 'active' : ''}" data-ticker="${p.ticker}" data-id="${p.id}" style="background-color: var(--background-primary);">
                <div class="proposal-info">
                     <span class="log-action ${p.action.toLowerCase()}">${p.action}</span>
                     <div>
                        <div class="proposal-reasoning">
                           <strong>${p.ticker}</strong> at ~${formatCurrency(p.decisionPrice || 0, state.settings.currency)}
                           <br/><small>Confidence: ${p.tradePlan.confidence}</small>
                        </div>
                     </div>
                </div>
                <div class="proposal-actions">
                    <button class="proposal-button approve" data-action="approve" data-id="${p.id}">Approve</button>
                    <button class="proposal-button reject" data-action="reject" data-id="${p.id}">Reject</button>
                </div>
            </div>
        `).join('');
    }

    renderKaitoChart();
}

function renderOnyxView() {
    if (!onyxRiskGauge || !onyxRiskNarrative || !onyxActiveHedges) return;

    const score = state.onyx.riskScore;
    const circumference = 54 * 2 * Math.PI;
    const offset = circumference - (score / 100) * circumference;
    const hue = (1 - score / 100) * 120; // 0=red, 120=green
    let riskColor = `hsl(${hue}, 80%, 50%)`;

    if (score > 70) riskColor = 'var(--accent-red)';
    else if (score > 40) riskColor = 'var(--accent-yellow)';
    
    onyxRiskGauge.innerHTML = `
        <svg viewBox="0 0 120 120" class="risk-gauge">
            <circle class="gauge-bg" cx="60" cy="60" r="54"></circle>
            <circle class="gauge-fg" cx="60" cy="60" r="54" stroke-dasharray="${circumference}" style="stroke-dashoffset: ${offset}; stroke: ${riskColor};"></circle>
            <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" class="gauge-text" style="fill: ${riskColor};">${score.toFixed(0)}</text>
            <text x="50%" y="65%" dominant-baseline="middle" text-anchor="middle" class="gauge-label">Risk Score</text>
        </svg>
    `;

    onyxRiskNarrative.textContent = state.onyx.riskNarrative;
    onyxSourcesContent.innerHTML = state.onyx.sources.length > 0 ? renderSources(state.onyx.sources) : `<p class="placeholder-text">No sources for current analysis.</p>`;
    
    if(state.onyx.activeHedges.length === 0) {
        onyxActiveHedges.innerHTML = `<p class="placeholder">No active hedges deployed.</p>`;
    } else {
        onyxActiveHedges.innerHTML = `<table class="active-hedges-table">
            <thead><tr><th>Instrument</th><th>Quantity</th><th>Rationale</th><th>Status</th></tr></thead>
            <tbody>
                ${state.onyx.activeHedges.map(h => `
                    <tr>
                        <td class="hedge-instrument">${h.instrument}</td>
                        <td>${h.quantity}</td>
                        <td class="hedge-rationale">${h.rationale}</td>
                        <td class="positive">${h.status}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>`
    }

    const yieldCurveContent = document.getElementById('onyx-yield-curve-content');
    if (yieldCurveContent) {
        if (state.onyx.yieldCurveData.length === 0) {
            yieldCurveContent.innerHTML = `<p class="placeholder">No recent yield curve data available.</p>`;
        } else {
            const tenYear = state.onyx.yieldCurveData.find(d => d.maturity.includes('10 Yr'));
            const twoYear = state.onyx.yieldCurveData.find(d => d.maturity.includes('2 Yr'));
            const threeMonth = state.onyx.yieldCurveData.find(d => d.maturity.includes('3 Mo'));

            const is10y2yInverted = tenYear && twoYear && parseFloat(tenYear.rate) < parseFloat(twoYear.rate);
            const is10y3mInverted = tenYear && threeMonth && parseFloat(tenYear.rate) < parseFloat(threeMonth.rate);

            yieldCurveContent.innerHTML = `
                <div class="table-container">
                    <table class="yield-curve-table">
                        <thead><tr><th>Maturity</th><th>Rate (%)</th></tr></thead>
                        <tbody>
                            ${state.onyx.yieldCurveData.map(d => {
                                let className = '';
                                if (is10y2yInverted && (d.maturity.includes('10 Yr') || d.maturity.includes('2 Yr'))) {
                                    className = 'inverted-yield';
                                }
                                if (is10y3mInverted && (d.maturity.includes('10 Yr') || d.maturity.includes('3 Mo'))) {
                                    className = 'inverted-yield';
                                }
                                return `
                                <tr class="${className}">
                                    <td>${d.maturity}</td>
                                    <td>${d.rate}</td>
                                </tr>
                                `
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }
    }
}

function renderSystemStatus() {
    if (!systemStatusContent) return;

    let activityHtml = `<div class="spinner"></div><span>${state.currentActivity}</span>`;
    if (!state.isAiWorking && !state.isLoopActive) {
        activityHtml = `<span>${state.currentActivity}</span>`;
    } else if (!state.isAiWorking && state.isLoopActive) {
        activityHtml = `<span>Idle. Waiting for next cycle.</span>`;
    }

    const logHtml = state.systemActivityLog.slice(-5).reverse().map(log => `<p>${log}</p>`).join('');

    const mandate = state.strategicMandate;
    let mandateIcon = '⚙️';
    let mandateClass = 'mandate-balanced';
    if(mandate.current === 'AGGRESSIVE_GROWTH') { mandateIcon = '🚀'; mandateClass = 'mandate-growth'; }
    if(mandate.current === 'CAPITAL_PRESERVATION') { mandateIcon = '🛡️'; mandateClass = 'mandate-preservation'; }

    systemStatusContent.innerHTML = `
        <div class="status-header">
            <div class="status-current-activity">${activityHtml}</div>
            <p id="status-countdown" class="status-countdown">--:--:--</p>
        </div>
        <div class="status-mandate">
            <div class="status-mandate-title"><span class="icon">${mandateIcon}</span><span class="${mandateClass}">${mandate.current.replace(/_/g, ' ')}</span></div>
            <p class="status-mandate-rationale">${mandate.rationale}</p>
        </div>
        <div class="status-activity-log">${logHtml}</div>
    `;
    
    if (state.countdownIntervalId) clearInterval(state.countdownIntervalId);
    if(state.isLoopActive) {
        state.countdownIntervalId = window.setInterval(updateCountdown, 1000);
        updateCountdown();
    }
}

function renderStrategicCommand() {
    if (!strategicCommandContent) return;

    const mandates: { id: StrategicMandate; icon: string; title: string; desc: string; }[] = [
        { id: 'AGGRESSIVE_GROWTH', icon: '🚀', title: 'Aggressive Growth', desc: 'Prioritize finding new investments.' },
        { id: 'BALANCED_OPERATION', icon: '⚙️', title: 'Balanced Operation', desc: 'Balance new opportunities and monitoring.' },
        { id: 'CAPITAL_PRESERVATION', icon: '🛡️', title: 'Capital Preservation', desc: 'Halt new scans; focus on risk.' },
    ];

    strategicCommandContent.innerHTML = `
        <div class="mandate-buttons">
        ${mandates.map(m => `
            <button class="mandate-button ${m.id === state.strategicMandate.current ? `active ${m.id.split('_')[1].toLowerCase()}` : ''}" data-mandate="${m.id}">
                <span class="mandate-icon ${m.id.split('_')[1].toLowerCase()}">${m.icon}</span>
                <div class="mandate-text-content">
                    <strong>${m.title}</strong>
                    <small>${m.desc}</small>
                </div>
            </button>
        `).join('')}
        </div>
        ${state.strategicMandate.isUserOverride ? `<p class="placeholder-text" style="text-align:center; font-style:italic;">AI Strategist is paused. Your mandate is active.</p>`: ''}
    `;
}

function renderMarketScreener() {
    if (!marketS