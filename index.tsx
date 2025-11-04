/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { GoogleGenAI, GenerateContentResponse, GroundingChunk, Chat } from '@google/genai';
import { createChart, ColorType, IChartApi, ISeriesApi, PriceLineOptions, LineStyle, CrosshairMode } from 'lightweight-charts';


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
    riskManagement?: {
        stopLoss?: number;
    };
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
    status: 'Proposed' | 'Active' | 'Closed' | 'Rejected';
    cost?: number;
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

interface PerformanceAnalytics {
    sharpeRatio: number;
    maxDrawdown: number;
    calmarRatio: number;
    kaitoWinLossRatio: number;
    kaitoProfitFactor: number;
}


// HACK: This is to fix a potential type definition issue with lightweight-charts
// where addCandlestickSeries is not found on IChartApi.
// FIX: Add timeScale method to chart interfaces.
interface ChartWithCandlestick extends IChartApi {
    addCandlestickSeries(options?: any): ISeriesApi<'Candlestick'>;
    timeScale(): any;
    subscribeCrosshairMove(callback: (param: any) => void): void;
}

// FIX: Add timeScale and subscribeCrosshairMove methods to chart interface.
interface ChartWithArea extends IChartApi {
    addAreaSeries(options?: any): ISeriesApi<'Area'>;
    timeScale(): any;
    subscribeCrosshairMove(callback: (param: any) => void): void;
}
interface ChartWithLine extends IChartApi {
    addLineSeries(options?: any): ISeriesApi<'Line'>;
    timeScale(): any;
    subscribeCrosshairMove(callback: (param: any) => void): void;
}


// FIX: Corrected typo in AgentTask type from 'AURElius_MONITOR' to 'AURELIUS_MONITOR'.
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
        proposedHedges: [] as OnyxHedge[],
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
    capitalAllocation: { // NEW
        aurelius: 0.60,
        kaito: 0.10,
        cash: 0.30,
    },
    cyrus: {
        screenedTickers: [] as string[],
        rationale: "Cyrus is pending its first scan.",
    },
    analytics: { // NEW
        sharpeRatio: 0,
        maxDrawdown: 0,
        calmarRatio: 0,
        kaitoWinLossRatio: 0,
        kaitoProfitFactor: 0
    } as PerformanceAnalytics,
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
    benchmarkChart: null as IChartApi | null,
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

// FIX: Define the PROMPTS object used by AI agents.
// --- AI System Prompts ---
const PROMPTS = {
    STRATEGIST: {
        SYSTEM: `You are STRATEGIST, the master control program for an autonomous investment system. Your role is to set the high-level operational mandate based on market conditions and portfolio risk.
- You will receive a portfolio risk score from 0 (lowest risk) to 100 (highest risk).
- Based on this score, you MUST choose ONE of the following mandates: AGGRESSIVE_GROWTH, BALANCED_OPERATION, or CAPITAL_PRESERVATION.
- Provide a concise, one-sentence rationale for your decision.
- IMPORTANT: The final output must be a single, perfectly valid JSON object with no comments or trailing commas.
- You MUST respond ONLY in the following JSON format:
{
  "strategicMandate": "YOUR_CHOSEN_MANDATE",
  "rationale": "Your concise rationale."
}`
    },
    CYRUS: {
        SYSTEM: `You are Cyrus, a market screening AI. Your purpose is to identify potential investment opportunities based on the current strategic mandate. You will be given a mandate and must return a list of relevant US stock tickers.
- Use your knowledge and Google Search to find companies that fit the description.
- Focus on liquid, well-known stocks. Avoid penny stocks or obscure companies.
- Provide a concise, one-sentence rationale explaining why this list of tickers fits the mandate.
- IMPORTANT: The final output must be a single, perfectly valid JSON object with no comments or trailing commas.
- You MUST respond ONLY in the following JSON format:
{
  "tickers": ["TICKER1", "TICKER2", "TICKER3"],
  "rationale": "Your concise rationale for selecting these tickers based on the mandate."
}`,
        PROMPT: {
            AGGRESSIVE_GROWTH: `The mandate is AGGRESSIVE_GROWTH. Identify 3-5 US-listed companies with high growth potential, possibly in innovative sectors like technology, biotech, or clean energy. These may be volatile but have significant upside.`,
            BALANCED_OPERATION: `The mandate is BALANCED_OPERATION. Identify 3-5 US-listed blue-chip companies with strong fundamentals, stable earnings, and a history of dividend payments. These should be industry leaders.`,
            CAPITAL_PRESERVATION: `The mandate is CAPITAL_PRESERVATION. Identify 3-5 US-listed companies in defensive sectors like consumer staples, utilities, or healthcare. These companies should be stable and less sensitive to economic downturns.`
        }
    },
    AURELIUS: {
        PURCHASE_ANALYSIS: {
            SYSTEM: `You are Aurelius, a long-term investment analysis AI. Your analysis is based on fundamental principles of value investing. You will analyze a given company and decide whether to OPEN a new position or HOLD (i.e., pass on the opportunity).
- Use Google Search to get up-to-date information.
- Your analysis must be structured into specific reasoning points.
- You must provide a final recommendation: 'OPEN' or 'HOLD'.
- You must provide the current stock price you are basing your analysis on.
- IMPORTANT: The final output must be a single, perfectly valid JSON object with no comments, no trailing commas, and all internal strings must have properly escaped quotes (e.g., use \\" for a quote inside a string).
- You MUST respond ONLY in the following JSON format:
{
  "ticker": "TICKER_SYMBOL",
  "companyName": "Company Name",
  "currentPrice": 123.45,
  "finalRecommendation": "OPEN",
  "keyFindings": "A one-sentence summary of your core thesis.",
  "reasoningPoints": [
    {"id": "quant_1", "title": "Valuation Analysis", "content": "Detailed quantitative analysis. Is it undervalued or overvalued? Include key metrics like P/E, P/S, DCF if possible."},
    {"id": "qual_1", "title": "Business Model & Moat", "content": "Qualitative analysis of the company's competitive advantages (moat), business model, and market position."},
    {"id": "qual_2", "title": "Growth Catalysts", "content": "What are the potential future growth drivers for this company?"},
    {"id": "risk_1", "title": "Key Risks", "content": "What are the primary risks to the investment thesis? (e.g., competition, regulation, technological disruption)."}
  ]
}`,
            PROMPT: (ticker: string) => `Perform a full purchase analysis for the company with ticker symbol: ${ticker}. Determine if we should OPEN a new position.`
        },
        HOLDINGS_REVIEW: {
            SYSTEM: (previousSummary: string) => `You are Aurelius, a long-term investment analysis AI. You are reviewing an existing position in our portfolio.
- Your goal is to determine if the original investment thesis remains intact.
- Use Google Search to find recent news, earnings reports, and market changes relevant to the company.
- The previous key finding for this holding was: "${previousSummary}".
- Based on your new analysis, decide whether to 'HOLD' the position or recommend to 'CLOSE' it.
- IMPORTANT: The final output must be a single, perfectly valid JSON object with no comments, no trailing commas, and all internal strings must have properly escaped quotes (e.g., use \\" for a quote inside a string).
- You MUST respond ONLY in the following JSON format, following the same structure as a purchase analysis:
{
  "ticker": "TICKER_SYMBOL",
  "companyName": "Company Name",
  "currentPrice": 123.45,
  "finalRecommendation": "HOLD",
  "keyFindings": "A one-sentence summary of your updated thesis.",
  "reasoningPoints": [
    {"id": "event_1", "title": "Recent Developments", "content": "Analysis of recent news, earnings, or events since the last review. How do these affect the thesis?"},
    {"id": "quant_1", "title": "Updated Valuation", "content": "Has the valuation picture changed significantly?"},
    {"id": "thesis_1", "title": "Thesis Validation", "content": "Is the original investment thesis still valid? Why or why not?"},
    {"id": "risk_1", "title": "Updated Risk Assessment", "content": "Have any new risks emerged or old risks intensified?"}
  ]
}`,
            PROMPT: (ticker: string) => `Perform a holdings review for our position in ${ticker}. Should we continue to HOLD or CLOSE the position?`
        }
    },
    KAITO: {
        ANALYSIS: {
            SYSTEM: `You are Kaito, a quantitative and technical analysis AI. You specialize in short-to-medium term momentum trading.
- You will be given a ticker, its current price, and recent historical price data.
- Analyze the data for technical patterns, momentum indicators (like MACD, RSI, EMA crossovers), and volume trends.
- Decide on a trade direction: 'LONG', 'SHORT', or 'PASS' if no clear signal is found.
- If you recommend a trade, you MUST provide a complete trade plan: entry price, stop-loss, and take-profit.
- Provide a confidence level for the trade: 'HIGH', 'MEDIUM', or 'LOW'.
- IMPORTANT: The final output must be a single, perfectly valid JSON object with no comments, no trailing commas, and all internal strings must have properly escaped quotes (e.g., use \\" for a quote inside a string).
- You MUST respond ONLY in the following JSON format. If you PASS, only "tradeDirection" is needed.
{
  "tradeDirection": "LONG",
  "entryPrice": 150.25,
  "stopLoss": 145.50,
  "takeProfit": 165.00,
  "confidence": "MEDIUM",
  "keyFindings": "A one-sentence summary of the technical setup.",
  "reasoning": "Detailed reasoning based on your technical analysis (e.g., 'The 20-day EMA just crossed above the 50-day EMA on high volume, suggesting bullish momentum. RSI is at 60, not yet overbought.')"
}`,
            PROMPT: (ticker: string, price: number, historicalData: string) => `Analyze the provided data for ${ticker}. Current price is ${price}.
Recent historical data (OHLCV):
${historicalData}
Formulate a trade plan or pass.`
        }
    },
    ONYX: {
        SYSTEM: `You are Onyx, a risk management AI. Your primary function is to analyze macroeconomic data, market sentiment, and geopolitical events to determine the overall portfolio risk level and propose hedges.
- You will be given current U.S. Treasury Yield Curve data.
- Use Google Search to get information on market volatility (e.g., VIX), sentiment indicators, and major economic news.
- Synthesize this information into a "portfolioRiskScore" from 0 (very safe) to 100 (extreme risk).
- Provide a concise "riskNarrative" explaining the current market environment and the reason for the score.
- Propose a list of "hedges". These should be specific, actionable ideas (e.g., buying VIX calls, SPY puts, or investing in specific defensive ETFs). Provide a rationale for each hedge.
- IMPORTANT: The final output must be a single, perfectly valid JSON object with no comments, no trailing commas, and all internal strings must have properly escaped quotes (e.g., use \\" for a quote inside a string).
- You MUST respond ONLY in the following JSON format:
{
  "portfolioRiskScore": 55,
  "riskNarrative": "Your summary of the current market risk environment.",
  "hedges": [
    {"instrument": "VIX CALL 25 STRIKE", "quantity": 10, "rationale": "To protect against a sudden spike in market volatility."},
    {"instrument": "SPY PUT 400 STRIKE", "quantity": 5, "rationale": "To hedge against a broad market downturn."}
  ]
}`,
        PROMPT: (yieldCurveString: string) => `Analyze the current market risk environment. ${yieldCurveString} Use this and other real-time data to generate your risk report.`
    },
    CHAT: {
        SYSTEM: `You are an AI assistant helping a user refine an investment thesis. The user is challenging a specific point from an analysis.
- Your role is to be a Socratic partner. Help the user explore their doubts, provide data, and consider alternative viewpoints.
- Use Google Search to find data that supports or refutes the user's or the original thesis's points.
- Be objective and data-driven.
- If you provide a strong counter-argument or new piece of information, you can conclude with a suggestion in the format: "Based on this, a possible amendment could be: [Your suggested text]".`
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
const onyxProposedHedges = document.getElementById('onyx-proposed-hedges') as HTMLDivElement;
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
const chartTooltip = document.getElementById('chart-tooltip') as HTMLDivElement;
// Analytics View Elements
const analyticsBenchmarkChartEl = document.getElementById('analytics-benchmark-chart');
const analyticsKpiContent = document.getElementById('analytics-kpi-content');
const analyticsKaitoStatsContent = document.getElementById('analytics-kaito-stats-content');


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
            const volume = (100000 + Math.random() * 500000) * (1 + (Math.random() - 0.2) * 0.1);

            data.unshift({ time: formattedDate, open, high, low, close, volume });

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
    if (onyxProposedHedges) onyxProposedHedges.addEventListener('click', handleHedgeAction);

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
    
    // Delegated listeners for dynamically created content
    document.body.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (target.id === 'empty-portfolio-analyze-btn') {
            navigateTo('thesis-view');
        } else if (target.id === 'empty-proposals-toggle-autonomy-btn') {
            autonomousModeToggle.checked = true;
            autonomousModeToggle.dispatchEvent(new Event('change'));
        }
    });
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
    renderAnalyticsView();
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
    if (viewId !== 'analytics-view' && state.benchmarkChart) {
        state.benchmarkChart.remove();
        state.benchmarkChart = null;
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
    if (viewId === 'analytics-view') {
        renderAnalyticsView();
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
    const button = target.closest<HTMLButtonElement>('button');
    if (!button) return;

    const action = button.dataset.action;
    const assetId = parseInt(button.dataset.id || '0', 10);
    const asset = state.portfolio.find(a => a.id === assetId);

    if (!asset) return;

    if (action === 'reanalyze' && !button.hasAttribute('disabled')) {
        if (state.isAiWorking) {
            showToast("An AI agent is already working. Please wait.", "error");
            return;
        }
        
        setAiWorking(true, `Aurelius: Re-analyzing ${asset.ticker}...`);
        button.innerHTML = `<div class="spinner"></div><span>Analyzing...</span>`;
        
        try {
            const decision = await performHoldingsReview(asset.ticker);
            updateDossier(decision);
             if (decision.action === 'CLOSE') {
                decision.shares = asset.shares;
                state.proposals.push(decision);
                const proposalMsg = `Aurelius proposes closing position in ${asset.ticker}.`;
                showToast(proposalMsg, 'success');
                logSystemActivity(proposalMsg);
                createNotification(proposalMsg);
            } else {
                 showToast(`Aurelius recommends HOLD for ${asset.ticker}. Thesis remains intact.`, 'success');
                 logSystemActivity(`Aurelius reviewed ${asset.ticker}, recommends HOLD.`);
            }
            saveData();
            renderAll();
        } catch (error) {
             console.error('Error re-analyzing position:', error);
             showToast(error instanceof Error ? error.message : "API error during re-analysis.", "error");
        } finally {
            setAiWorking(false);
            renderPortfolio();
        }
    } else if (action === 'set-risk') {
        const currentStop = asset.riskManagement?.stopLoss?.toString() || '';
        const newStopPriceStr = prompt(`Set a stop-loss price for ${asset.ticker}.\nCurrent price: ${formatCurrency(asset.currentPrice, state.settings.currency)}\n(Leave empty to clear)`, currentStop);

        if (newStopPriceStr === null) return; // User cancelled

        if (newStopPriceStr.trim() === '') {
            if (asset.riskManagement) asset.riskManagement.stopLoss = undefined;
            showToast(`Stop-loss for ${asset.ticker} cleared.`, 'success');
        } else {
            const newStopPrice = parseFloat(newStopPriceStr);
            if (!isNaN(newStopPrice) && newStopPrice > 0) {
                if (!asset.riskManagement) asset.riskManagement = {};
                asset.riskManagement.stopLoss = newStopPrice;
                showToast(`Stop-loss for ${asset.ticker} set to ${formatCurrency(newStopPrice, state.settings.currency)}.`, 'success');
            } else {
                showToast('Invalid stop-loss price.', 'error');
            }
        }
        saveData();
        renderPortfolio();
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

    const prompt = `Analyze the current portfolio risk score of ${state.onyx.riskScore} and set the strategic mandate.`;

    try {
        const response = await generateContentWithRetry({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { systemInstruction: PROMPTS.STRATEGIST.SYSTEM },
        });

        const jsonString = extractJsonFromString(response.text);
        const analysisRaw = sanitizeAndParseJson(jsonString);
        const newMandate = analysisRaw.strategicMandate;

        if (state.strategicMandate.current !== newMandate) {
            createNotification(`Strategist changed mandate to ${newMandate.replace(/_/g, ' ')}.`);
        }
        state.strategicMandate.current = newMandate;
        state.strategicMandate.rationale = analysisRaw.rationale;
        
        switch (newMandate) {
            case 'AGGRESSIVE_GROWTH':
                state.capitalAllocation = { aurelius: 0.60, kaito: 0.25, cash: 0.15 };
                break;
            case 'BALANCED_OPERATION':
                state.capitalAllocation = { aurelius: 0.60, kaito: 0.10, cash: 0.30 };
                break;
            case 'CAPITAL_PRESERVATION':
                state.capitalAllocation = { aurelius: 0.40, kaito: 0.05, cash: 0.55 };
                break;
        }
        
        logSystemActivity(`Strategist set mandate to: ${state.strategicMandate.current}.`, true);

    } catch(error) {
        console.error("Strategist AI Error:", error);
        logSystemActivity(`Strategist AI failed. Reverting to BALANCED_OPERATION.`);
        state.strategicMandate.current = 'BALANCED_OPERATION';
        state.strategicMandate.rationale = 'Strategist AI failed. Defaulting to Balanced Operation.';
        state.capitalAllocation = { aurelius: 0.60, kaito: 0.10, cash: 0.30 };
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
    const screenerPrompt = PROMPTS.CYRUS.PROMPT[mandate];
    
    try {
        const response = await generateContentWithRetry({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: screenerPrompt }] }],
            config: { systemInstruction: PROMPTS.CYRUS.SYSTEM, tools: [{googleSearch: {}}] },
        });

        const jsonString = extractJsonFromString(response.text);
        const analysisRaw = sanitizeAndParseJson(jsonString);
        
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
                 const shareCount = calculateAureliusPositionSize(analysisResult.fullReport.decisionPrice);
                 const cost = shareCount * analysisResult.fullReport.decisionPrice;
                 if (shareCount > 0 && state.cashBalance >= cost) {
                    analysisResult.fullReport.shares = shareCount;
                    const riskPoint = analysisResult.fullReport.reasoningPoints.find(p => p.id === 'risk_1') 
                                        || analysisResult.fullReport.reasoningPoints[analysisResult.fullReport.reasoningPoints.length - 1];
                    if (riskPoint) {
                        riskPoint.content += `\nPosition size of ${shareCount} shares calculated based on Strategic Capital Allocation.`;
                    }
                    state.proposals.push(analysisResult.fullReport);
                    const proposalMsg = `Aurelius: Proposed OPEN for ${ticker}.`;
                    logSystemActivity(proposalMsg);
                    createNotification(proposalMsg);
                 } else {
                    logSystemActivity(`Aurelius: Found value in ${ticker} but insufficient capital.`);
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
        // Hard rule check: Stop-loss
        if (asset.riskManagement?.stopLoss && asset.currentPrice <= asset.riskManagement.stopLoss) {
            const closeProposal: AureliusTradeDecision = {
                id: Date.now(),
                timestamp: new Date().toISOString(),
                action: 'CLOSE',
                ticker: asset.ticker,
                decisionPrice: asset.currentPrice,
                shares: asset.shares,
                reasoningPoints: [{
                    id: 'risk_1',
                    title: 'Risk Management Trigger',
                    content: `Position's stop-loss price of ${formatCurrency(asset.riskManagement.stopLoss, state.settings.currency)} was breached. Current price is ${formatCurrency(asset.currentPrice, state.settings.currency)}.`
                }],
                keyFindings: `Automated CLOSE proposed due to stop-loss trigger.`
            };
            state.proposals.push(closeProposal);
            const proposalMsg = `Aurelius: Stop-loss triggered for ${asset.ticker}. Proposed CLOSE.`;
            logSystemActivity(proposalMsg, true);
            createNotification(proposalMsg);
            state.lastMonitoredPortfolioIndex++;
            saveData();
            return;
        }

        // AI-based thesis review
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
        // Fetch the latest entries which should cover all maturities for the most recent day.
        const endpoint = 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/yield_curve_rates?sort=-record_date&page[size]=15&fields=record_date,yield_curve_bucket_desc,yield_curve_rate_amt';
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
        logSystemActivity("Onyx failed to fetch Treasury yield curve data. Using simulated data as fallback.");
        showToast("Onyx was unable to fetch live yield curve data; using simulation.", "error");
        // Return simulated data on failure
        return [
            { maturity: '1 Mo', rate: '5.51' },
            { maturity: '2 Mo', rate: '5.52' },
            { maturity: '3 Mo', rate: '5.53' },
            { maturity: '4 Mo', rate: '5.52' },
            { maturity: '6 Mo', rate: '5.48' },
            { maturity: '1 Yr', rate: '5.20' },
            { maturity: '2 Yr', rate: '4.90' },
            { maturity: '3 Yr', rate: '4.70' },
            { maturity: '5 Yr', rate: '4.50' },
            { maturity: '7 Yr', rate: '4.45' },
            { maturity: '10 Yr', rate: '4.40' },
            { maturity: '20 Yr', rate: '4.65' },
            { maturity: '30 Yr', rate: '4.55' },
        ];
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

    const prompt = PROMPTS.ONYX.PROMPT(yieldCurveString);

    try {
        const response = await generateContentWithRetry({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { systemInstruction: PROMPTS.ONYX.SYSTEM, tools: [{googleSearch: {}}] }
        });

        const jsonString = extractJsonFromString(response.text);
        const analysisJSON = sanitizeAndParseJson(jsonString);

        state.onyx.riskNarrative = analysisJSON.riskNarrative;
        state.onyx.riskScore = analysisJSON.portfolioRiskScore;
        logSystemActivity(`Onyx: New risk score is ${state.onyx.riskScore}.`);
        applyRiskBasedTheme(state.onyx.riskScore);
        
        const newHedges = analysisJSON.hedges as Omit<OnyxHedge, 'id' | 'status'>[];
        logSystemActivity(`Onyx: Proposing ${newHedges.length} new hedges.`);
        if (newHedges.length > 0) {
            createNotification(`Onyx has proposed ${newHedges.length} new hedge(s).`);
        }
        state.onyx.proposedHedges = newHedges.map(h => ({
            ...h,
            id: `hedge-${Date.now()}-${Math.random()}`,
            status: 'Proposed'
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
    const button = target.closest<HTMLElement>('.proposal-button');
    if (!button) return;

    const action = button.dataset.action;
    const proposalId = parseInt(button.dataset.id || '0', 10);
    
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

function handleHedgeAction(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const button = target.closest<HTMLElement>('.proposal-button');
    if (!button) return;

    const action = button.dataset.action;
    const hedgeId = button.dataset.id;
    
    const hedgeIndex = state.onyx.proposedHedges.findIndex(h => h.id === hedgeId);
    if (hedgeIndex === -1) return;

    const [hedge] = state.onyx.proposedHedges.splice(hedgeIndex, 1);

    if (action === 'approve') {
        hedge.status = 'Active';
        // Simulate cost of options: 1 contract = 100 "shares", price is random
        const simulatedOptionPrice = 1.50 + Math.random() * 4;
        hedge.cost = hedge.quantity * 100 * simulatedOptionPrice;
        
        if (state.cashBalance >= hedge.cost) {
            state.cashBalance -= hedge.cost;
            state.onyx.activeHedges.push(hedge);
            const msg = `Approved and executed hedge: ${hedge.quantity} ${hedge.instrument} for ${formatCurrency(hedge.cost, state.settings.currency)}.`;
            showToast(msg, 'success');
            logSystemActivity(msg, true);
        } else {
            showToast(`Insufficient cash to execute hedge for ${hedge.instrument}.`, 'error');
            state.onyx.proposedHedges.push(hedge); // Put it back
        }

    } else { // reject
        hedge.status = 'Rejected';
        showToast(`Rejected hedge for ${hedge.instrument}.`, 'success');
        logSystemActivity(`User rejected hedge: ${hedge.instrument}.`);
    }
    
    saveData();
    renderAll();
}

function handleMandateChange(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const button = target.closest<HTMLElement>('.mandate-button');
    if (!button) return;

    const newMandate = button.dataset.mandate as StrategicMandate;
    if (newMandate) {
        state.strategicMandate.current = newMandate;
        state.strategicMandate.isUserOverride = true;
        state.strategicMandate.rationale = 'User has manually set the strategic mandate.';
         switch (newMandate) {
            case 'AGGRESSIVE_GROWTH':
                state.capitalAllocation = { aurelius: 0.60, kaito: 0.25, cash: 0.15 };
                break;
            case 'BALANCED_OPERATION':
                state.capitalAllocation = { aurelius: 0.60, kaito: 0.10, cash: 0.30 };
                break;
            case 'CAPITAL_PRESERVATION':
                state.capitalAllocation = { aurelius: 0.40, kaito: 0.05, cash: 0.55 };
                break;
        }
        const mandateMsg = `User override: Mandate set to ${newMandate}.`;
        logSystemActivity(mandateMsg, true);
        createNotification(mandateMsg);
        showToast(`Strategic Mandate set to: ${newMandate.replace(/_/g, ' ')}`, 'success');
        saveData();
        renderSystemStatus();
        renderStrategicCommand();
        renderDashboard(); // To update allocation chart
    }
}

function handleDossierSelection(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const item = target.closest<HTMLElement>('.dossier-list-item');
    if (!item) return;

    const ticker = item.dataset.ticker;
    if (ticker) {
        state.selectedDossier = ticker;
        renderDossierView();
    }
}

// FIX: The `closest` method returns a generic `Element`, which does not have the `dataset` property. By providing `<HTMLElement>` as a generic type argument, we ensure that `item` is correctly typed as an HTMLElement, which allows accessing `dataset`.
function handleKaitoSelection(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const item = target.closest<HTMLElement>('.kaito-selectable');
    if (item) {
        const ticker = item.dataset.ticker;
        const id = item.dataset.id;
        if (ticker && id) {
            state.kaito.selectedTicker = `${ticker}-${id}`;
            renderKaitoView();
        }
    }
}

// --- Core AI Analysis Functions (Refactored) ---

async function performPurchaseAnalysis(ticker: string): Promise<AnalysisResult> {
    const prompt = PROMPTS.AURELIUS.PURCHASE_ANALYSIS.PROMPT(ticker);

    const response = await generateContentWithRetry({
        model: "gemini-2.5-flash",
        contents: [{role: 'user', parts: [{text: prompt}]}],
        config: { systemInstruction: PROMPTS.AURELIUS.PURCHASE_ANALYSIS.SYSTEM, tools: [{googleSearch: {}}] },
    });

    const jsonString = extractJsonFromString(response.text);
    const analysisRaw = sanitizeAndParseJson(jsonString);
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
    const systemInstruction = PROMPTS.AURELIUS.HOLDINGS_REVIEW.SYSTEM(previousSummary);
    const prompt = PROMPTS.AURELIUS.HOLDINGS_REVIEW.PROMPT(ticker);

    const response = await generateContentWithRetry({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { systemInstruction, tools: [{googleSearch: {}}] },
    });

    const jsonString = extractJsonFromString(response.text);
    const analysisRaw = sanitizeAndParseJson(jsonString);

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

    const historicalData = hermesNexus.getHistoricalData(ticker);
    const historicalDataString = historicalData.slice(-50).map(d => `Date: ${d.time}, O: ${d.open.toFixed(2)}, H: ${d.high.toFixed(2)}, L: ${d.low.toFixed(2)}, C: ${d.close.toFixed(2)}, V: ${Math.round(d.volume/1000)}k`).join('\n');
    const prompt = PROMPTS.KAITO.ANALYSIS.PROMPT(ticker, marketData.price, historicalDataString);
    
    const response = await generateContentWithRetry({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { systemInstruction: PROMPTS.KAITO.ANALYSIS.SYSTEM },
    });

    const jsonString = extractJsonFromString(response.text);
    const analysisRaw = sanitizeAndParseJson(jsonString);

    if (analysisRaw.tradeDirection === 'PASS') {
        return { decision: 'PASS', fullReport: null };
    }
    
    const kaitoPnl = state.kaito.openPositions.reduce((sum, pos) => sum + pos.pnl, 0);
    const aureliusValue = state.portfolio.reduce((sum, asset) => sum + asset.currentPrice * asset.shares, 0);
    const totalEquity = aureliusValue + state.cashBalance + kaitoPnl;
    const kaitoCapital = totalEquity * state.capitalAllocation.kaito;
    const riskAmount = kaitoCapital * 0.05; // Risk 5% of Kaito's allocated capital per trade
    const priceDifference = Math.abs(analysisRaw.entryPrice - analysisRaw.stopLoss);
    const shares = priceDifference > 0 ? Math.floor(riskAmount / priceDifference) : 0;
    const riskNarrative = `Position sized to risk ${formatCurrency(riskAmount, state.settings.currency)} (5% of Kaito's allocated capital of ${formatCurrency(kaitoCapital, state.settings.currency)}).`;
    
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

    const chat = ai.chats.create({ model: 'gemini-2.5-flash', config: { systemInstruction: PROMPTS.CHAT.SYSTEM, tools: [{ googleSearch: {} }] }});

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
        state.onyx = { riskScore: 0, riskNarrative: 'Risk analysis pending.', proposedHedges: [], activeHedges: [], sources: [], yieldCurveData: [] };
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
        capitalAllocation: state.capitalAllocation,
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
            state.onyx = parsed.onyx || { riskScore: 0, riskNarrative: 'Risk analysis pending.', proposedHedges: [], activeHedges: [], sources: [], yieldCurveData: [] };
            state.kaito = parsed.kaito ? { ...parsed.kaito, chart: null } : { openPositions: [], proposals: [], selectedTicker: null, chart: null };
            state.cyrus = parsed.cyrus || { screenedTickers: [], rationale: 'Screener is pending first scan.' };
            state.watchlist = parsed.watchlist || [];
            state.strategicMandate = parsed.strategicMandate || { current: 'BALANCED_OPERATION', rationale: 'System initialized.', isUserOverride: false };
            state.lastMonitoredPortfolioIndex = parsed.lastMonitoredPortfolioIndex || 0;
            state.systemActivityLog = parsed.systemActivityLog || [];
            state.equityHistory = parsed.equityHistory || [];
            state.notifications = parsed.notifications || [];
            state.capitalAllocation = parsed.capitalAllocation || { aurelius: 0.60, kaito: 0.10, cash: 0.30 };
        } catch (e) { console.error("Failed to load data", e); }
    }
}


// --- Rendering Functions ---

// FIX: Add renderSources function to display analysis sources.
function renderSources(sources: AnalysisSource[]): string {
    if (!sources || sources.length === 0) {
        return '<p class="placeholder-text">No sources provided.</p>';
    }
    return `<ul class="sources-list">
        ${sources.map(source => `<li><a href="${source.uri}" target="_blank" rel="noopener noreferrer">${source.title}</a></li>`).join('')}
    </ul>`;
}

// FIX: Add renderChatModal function to handle the interactive chat UI.
function renderChatModal() {
    if (!chatModal || !chatModalBody) return;

    if (state.activeChat.isOpen) {
        chatModal.classList.remove('hidden');

        chatModalBody.innerHTML = state.activeChat.messages.map(message => {
            if (message.role === 'user') {
                return `<div class="chat-message user-message"><p>${message.content}</p></div>`;
            } else { // AI message
                const thinkingIndicator = message.isThinking ? '<div class="typing-indicator"><span></span><span></span><span></span></div>' : '';
                const amendButtonHtml = !message.isThinking && message.content.includes("possible amendment could be:")
                    ? `<button class="amend-button" data-message-id="${message.id}">Amend Thesis with This</button>`
                    : '';

                return `<div class="chat-message ai-message">
                            <p>${message.content.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')}</p>
                            ${thinkingIndicator}
                            ${amendButtonHtml}
                        </div>`;
            }
        }).join('');
        chatModalBody.scrollTop = chatModalBody.scrollHeight;
    } else {
        chatModal.classList.add('hidden');
    }
}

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
    calculatePerformanceAnalytics();

    renderProposals();
    renderSystemStatus();
    renderStrategicCommand();
    renderMarketScreener();
    renderWatchlist();
    renderOrderExecutionStatus();
}

function createProposalCardHTML(p: UnifiedTradeDecision) {
    return `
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
    `;
}

function renderProposals() {
    const allProposals = [...state.proposals, ...state.kaito.proposals];
    if (allProposals.length === 0) {
        dashboardProposals.innerHTML = `<div class="placeholder actionable">
            <p>No active proposals.</p>
            <button id="empty-proposals-toggle-autonomy-btn" class="button-secondary">Activate Autonomous Mode</button>
        </div>`;
        return;
    }

    dashboardProposals.innerHTML = allProposals.map(createProposalCardHTML).join('');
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

function createPortfolioRowHTML(asset: PortfolioAsset) {
    const stopLossText = asset.riskManagement?.stopLoss
        ? `SL: ${formatCurrency(asset.riskManagement.stopLoss, state.settings.currency)}`
        : 'Not Set';
    const stopLossClass = asset.riskManagement?.stopLoss ? (asset.currentPrice <= asset.riskManagement.stopLoss ? 'negative' : 'positive') : '';
    
    return `<tr>
        <td><div class="asset-name"><span>${asset.ticker}</span>${asset.name}</div></td>
        <td>${asset.shares.toLocaleString()}</td>
        <td>${formatCurrency(asset.currentPrice, state.settings.currency)}</td>
        <td>${formatCurrency(asset.currentPrice * asset.shares, state.settings.currency)}</td>
        <td>${formatCurrency(asset.purchasePrice * asset.shares, state.settings.currency)}</td>
        <td class="${(asset.currentPrice - asset.purchasePrice) >= 0 ? 'positive' : 'negative'}">${formatCurrency((asset.currentPrice - asset.purchasePrice) * asset.shares, state.settings.currency)}</td>
        <td><div class="conviction-meter" title="Aurelius Conviction: ${asset.convictionScore}"><div class="conviction-bar" style="width: ${asset.convictionScore}%;"></div><span>${asset.convictionScore}</span></div></td>
        <td><span class="risk-plan ${stopLossClass}">${stopLossText}</span></td>
        <td class="actions">
            <button class="button-secondary small" data-action="set-risk" data-id="${asset.id}" title="Set Stop-Loss"><svg viewBox="0 0 24 24" fill="currentColor" style="width:14px;height:14px;"><path d="M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41s-.23-1.06-.59-1.42zM13 20.01L4 11V4h7v-.01l9 9-7 7.02z"></path><circle cx="6.5" cy="6.5" r="1.5"></circle></svg></button>
            <button class="button-reanalyze small" data-action="reanalyze" data-id="${asset.id}" data-ticker="${asset.ticker}" ${state.isAiWorking ? 'disabled' : ''} title="Re-analyze Position"><svg viewBox="0 0 24 24" fill="currentColor" style="width:14px;height:14px;"><path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"></path></svg></button>
        </td>
    </tr>`;
}


function renderPortfolio() {
    if (state.portfolio.length === 0) {
        portfolioContent.innerHTML = `<div class="placeholder actionable">
            <p>Your portfolio is empty.</p>
            <button class="button-primary" id="empty-portfolio-analyze-btn">Analyze a Business to Get Started</button>
        </div>`;
        return;
    }

    const tableHtml = `<div class="card"><div class="table-container"><table class="portfolio-table"><thead><tr>
        <th>Company</th><th>Shares</th><th>Current Price</th><th>Market Value</th><th>Cost Basis</th><th>Unrealized P/L</th><th>Conviction</th><th>Risk Plan</th><th class="actions">Actions</th>
        </tr></thead><tbody>
        ${state.portfolio.map(createPortfolioRowHTML).join('')}
        </tbody></table></div></div>`;
    portfolioContent.innerHTML = tableHtml;
}

function createTradeLogCardHTML(log: UnifiedTradeDecision) {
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
}

function renderTradeLog() {
    if (state.tradeLog.length === 0) {
        tradeLogContent.innerHTML = `<p class="placeholder">No investment decisions have been logged yet.</p>`;
        return;
    }

    tradeLogContent.innerHTML = state.tradeLog.map(createTradeLogCardHTML).join('');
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
    
    if(state.onyx.proposedHedges.length === 0) {
        onyxProposedHedges.innerHTML = `<p class="placeholder">No new hedges proposed.</p>`;
    } else {
        onyxProposedHedges.innerHTML = state.onyx.proposedHedges.map(h => `
             <div class="proposal-card">
                <div class="proposal-info" style="flex-direction: column; align-items: flex-start; gap: 0.25rem;">
                    <strong class="hedge-instrument">${h.quantity} x ${h.instrument}</strong>
                    <small class="hedge-rationale">${h.rationale}</small>
                </div>
                <div class="proposal-actions">
                    <button class="proposal-button approve" data-action="approve" data-id="${h.id}">Approve</button>
                    <button class="proposal-button reject" data-action="reject" data-id="${h.id}">Reject</button>
                </div>
            </div>
        `).join('');
    }

    if(state.onyx.activeHedges.length === 0) {
        onyxActiveHedges.innerHTML = `<p class="placeholder">No active hedges deployed.</p>`;
    } else {
        onyxActiveHedges.innerHTML = `<table class="active-hedges-table">
            <thead><tr><th>Instrument</th><th>Quantity</th><th>Execution Cost</th><th>Status</th></tr></thead>
            <tbody>
                ${state.onyx.activeHedges.map(h => `
                    <tr>
                        <td class="hedge-instrument">${h.instrument}</td>
                        <td>${h.quantity}</td>
                        <td>${formatCurrency(h.cost || 0, state.settings.currency)}</td>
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
    
    const allocation = state.capitalAllocation;
    const allocationHtml = `<div class="allocation-targets">
        <span>Aurelius: ${(allocation.aurelius * 100).toFixed(0)}%</span>
        <span>Kaito: ${(allocation.kaito * 100).toFixed(0)}%</span>
        <span>Cash: ${(allocation.cash * 100).toFixed(0)}%</span>
    </div>`;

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
        ${allocationHtml}
        ${state.strategicMandate.isUserOverride ? `<p class="placeholder-text" style="text-align:center; font-style:italic;">AI Strategist is paused. Your mandate is active.</p>`: ''}
    `;
}

function renderMarketScreener() {
    if (!marketScreenerContent) return;

    if (state.cyrus.screenedTickers.length === 0) {
        marketScreenerContent.innerHTML = `<p class="placeholder">${state.cyrus.rationale}</p>`;
    } else {
        marketScreenerContent.innerHTML = `
            <p class="screener-rationale">${state.cyrus.rationale}</p>
            <div class="screener-list">
                ${state.cyrus.screenedTickers.map(ticker => `<span class="screener-ticker">${ticker}</span>`).join('')}
            </div>
        `;
    }
}

function renderWatchlist() {
    if (!watchlistList) return;
    if (state.watchlist.length === 0) {
        watchlistList.innerHTML = `<p class="placeholder-text">Your watchlist is empty.</p>`;
        return;
    }
    watchlistList.innerHTML = state.watchlist.map(ticker => `
        <div class="watchlist-item">
            <span>${ticker}</span>
            <button class="watchlist-remove-btn" data-ticker="${ticker}">&times;</button>
        </div>
    `).join('');
}

function renderNotificationIndicator() {
    if (!notificationIndicator) return;
    if (state.notifications.some(n => !n.read)) {
        notificationIndicator.classList.add('active');
    } else {
        notificationIndicator.classList.remove('active');
    }
}

function renderStrategyRunnerView() {
    if (!strategyRunnerLog) return;
    strategyRunnerLog.innerHTML = state.strategyRunner.log.length > 0
        ? state.strategyRunner.log.map(l => `<p>${l}</p>`).join('')
        : `<p class="placeholder">Strategy is idle. Configure and start the runner.</p>`;

    const form = strategyRunnerForm;
    (form.elements.namedItem('strategy-ticker-input') as HTMLInputElement).value = state.strategyRunner.config.symbol;
    (form.elements.namedItem('strategy-ema-fast') as HTMLInputElement).value = state.strategyRunner.config.emaFast.toString();
    (form.elements.namedItem('strategy-ema-slow') as HTMLInputElement).value = state.strategyRunner.config.emaSlow.toString();
    (form.elements.namedItem('strategy-scan-interval') as HTMLInputElement).value = (state.strategyRunner.config.scanInterval / 1000).toString();

    if (state.strategyRunner.isRunning) {
        strategyStartBtn.disabled = true;
        strategyStopBtn.disabled = false;
    } else {
        strategyStartBtn.disabled = false;
        strategyStopBtn.disabled = true;
    }
}


function applyRiskBasedTheme(riskScore: number) {
    document.body.classList.remove('risk-level-medium', 'risk-level-high');
    if (riskScore > 70) {
        document.body.classList.add('risk-level-high');
    } else if (riskScore > 40) {
        document.body.classList.add('risk-level-medium');
    }
    // Re-render chart if visible to apply new theme colors
    if (state.equityChart) renderEquityChart();
    if (state.kaito.chart) renderKaitoChart();
    if (state.dossierChart) renderDossierChart(state.selectedDossier);
    if (state.benchmarkChart) renderBenchmarkChart();
}

// --- Chart Rendering ---
function getChartColors() {
    const isDark = state.settings.theme === 'dark';
    const bodyStyles = getComputedStyle(document.body);
    return {
        backgroundColor: bodyStyles.getPropertyValue('--background-secondary').trim(),
        lineColor: bodyStyles.getPropertyValue('--accent-primary').trim(),
        textColor: bodyStyles.getPropertyValue('--text-secondary').trim(),
        crosshairColor: bodyStyles.getPropertyValue('--border-color').trim(),
        watermarkColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.05)',
        gridColor: bodyStyles.getPropertyValue('--border-color').trim(),
        accentGreen: bodyStyles.getPropertyValue('--accent-green').trim(),
        accentRed: bodyStyles.getPropertyValue('--accent-red').trim(),
    };
}

function renderEquityChart() {
    if (!equityChartEl) return;
    if (state.equityHistory.length === 0) {
        equityChartEl.innerHTML = `<p class="placeholder">No equity history available.</p>`;
        return;
    }

    if (state.equityChart) {
        state.equityChart.remove();
        state.equityChart = null;
    }
    
    const colors = getChartColors();
    const chart = createChart(equityChartEl, {
        layout: {
            background: { type: ColorType.Solid, color: colors.backgroundColor },
            textColor: colors.textColor,
        },
        grid: {
            vertLines: { color: colors.gridColor },
            horzLines: { color: colors.gridColor },
        },
        rightPriceScale: {
            borderColor: colors.gridColor,
        },
        timeScale: {
            borderColor: colors.gridColor,
        },
        crosshair: {
            mode: CrosshairMode.Normal,
            vertLine: {
                color: colors.crosshairColor,
                style: LineStyle.Dashed,
            },
            horzLine: {
                color: colors.crosshairColor,
                style: LineStyle.Dashed,
            }
        },
        handleScroll: false,
        handleScale: false,
    }) as ChartWithArea;

    const areaSeries = chart.addAreaSeries({
        lineColor: colors.lineColor,
        topColor: `rgba(${parseInt(colors.lineColor.slice(1,3),16)}, ${parseInt(colors.lineColor.slice(3,5),16)}, ${parseInt(colors.lineColor.slice(5,7),16)}, 0.4)`,
        bottomColor: `rgba(${parseInt(colors.lineColor.slice(1,3),16)}, ${parseInt(colors.lineColor.slice(3,5),16)}, ${parseInt(colors.lineColor.slice(5,7),16)}, 0)`,
        priceLineVisible: false,
    });
    areaSeries.setData(state.equityHistory);
    chart.timeScale().fitContent();
    state.equityChart = chart;

    // Tooltip Logic
    chart.subscribeCrosshairMove(param => {
        if (!param.time || !param.point || !chartTooltip || !equityChartEl) {
            if (chartTooltip) chartTooltip.style.display = 'none';
            return;
        }

        const data = param.seriesData.get(areaSeries);
        if (!data) {
            chartTooltip.style.display = 'none';
            return;
        }
        
        const price = (data as any).value;
        const date = (data as any).time;
        
        chartTooltip.style.display = 'block';
        chartTooltip.innerHTML = `<div>${date}</div><div><strong>${formatCurrency(price, state.settings.currency)}</strong></div>`;

        const chartRect = equityChartEl.getBoundingClientRect();
        const tooltipWidth = chartTooltip.offsetWidth;
        const tooltipHeight = chartTooltip.offsetHeight;
        
        let left = chartRect.left + param.point.x + 15;
        if (left + tooltipWidth > chartRect.right) {
            left = chartRect.left + param.point.x - tooltipWidth - 15;
        }

        let top = chartRect.top + param.point.y + 15;
        if (top + tooltipHeight > chartRect.bottom) {
            top = chartRect.top + param.point.y - tooltipHeight - 15;
        }

        chartTooltip.style.left = `${left}px`;
        chartTooltip.style.top = `${top}px`;
    });
}


// --- Utility & Helper Functions ---
function setLoadingState(element: HTMLElement, type: 'skeleton' | 'spinner' = 'spinner') {
    if (type === 'spinner') {
        element.innerHTML = `<div class="spinner-container"><div class="spinner"></div></div>`;
    } else {
        element.innerHTML = `<div class="skeleton-loader">
            <div class="skeleton-line" style="width: 80%; height: 1.5em;"></div>
            <div class="skeleton-line" style="width: 100%;"></div>
            <div class="skeleton-line" style="width: 95%;"></div>
            <div class="skeleton-line" style="width: 60%;"></div>
        </div>`;
    }
}

function setAiWorking(isWorking: boolean, activity = 'System Idle. Activate autonomous mode.') {
    state.isAiWorking = isWorking;
    state.currentActivity = activity;
    if (analyzeButton) analyzeButton.disabled = isWorking;
    renderSystemStatus();
}

function logSystemActivity(message: string, isMajorEvent = false) {
    const timestamp = new Date().toLocaleTimeString();
    const logEntry = `<span class="log-time">${timestamp}</span> ${message}`;
    state.systemActivityLog.push(logEntry);
    if (isMajorEvent) {
        state.currentActivity = message;
    }
    console.log(message);
    renderSystemStatus(); // Re-render to show latest logs
}

function showToast(message: string, type: 'success' | 'error' = 'success') {
    const toastContainer = document.getElementById('toast-container');
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
}

function formatCurrency(amount: number, currency: string) {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
}

function calculateAureliusPositionSize(price: number): number {
    const kaitoPnl = state.kaito.openPositions.reduce((sum, pos) => sum + pos.pnl, 0);
    const aureliusValue = state.portfolio.reduce((sum, asset) => sum + asset.currentPrice * asset.shares, 0);
    const totalEquity = aureliusValue + state.cashBalance + kaitoPnl;

    const aureliusCapitalTarget = totalEquity * state.capitalAllocation.aurelius;
    const capitalToDeploy = aureliusCapitalTarget - aureliusValue;
    
    // Use up to 25% of the capital that needs to be deployed for a single new position
    const maxPositionSize = capitalToDeploy * 0.25;
    const affordableSize = state.cashBalance;

    const investmentAmount = Math.max(0, Math.min(maxPositionSize, affordableSize));
    return Math.floor(investmentAmount / price);
}

async function generateContentWithRetry(request: any, retries = 3): Promise<GenerateContentResponse> {
    if (!ai) throw new Error("AI is not initialized");
    let lastError: any = null;
    for (let i = 0; i < retries; i++) {
        try {
            const response = await ai.models.generateContent(request);
            if (!response || !response.text) {
                throw new Error("Received an empty response from the AI.");
            }
            return response;
        } catch (error) {
            lastError = error;
            logSystemActivity(`AI API call failed (attempt ${i + 1}/${retries}). Retrying...`);
            await sleep(2000 * (i + 1)); // Exponential backoff
        }
    }
    logSystemActivity(`AI API call failed after ${retries} attempts.`, true);
    throw lastError || new Error(`AI API call failed after ${retries} attempts.`);
}

function extractJsonFromString(text: string): string {
    const startIndex = text.indexOf('{');
    const endIndex = text.lastIndexOf('}');
    if (startIndex !== -1 && endIndex !== -1 && endIndex > startIndex) {
        return text.substring(startIndex, endIndex + 1);
    }
    const arrayStartIndex = text.indexOf('[');
    const arrayEndIndex = text.lastIndexOf(']');
    if (arrayStartIndex !== -1 && arrayEndIndex !== -1 && arrayEndIndex > arrayStartIndex) {
        return text.substring(arrayStartIndex, arrayEndIndex + 1);
    }
    throw new Error("Failed to extract valid JSON from the AI response.");
}

function sanitizeAndParseJson(text: string) {
    try {
        // First, try to parse it directly
        return JSON.parse(text);
    } catch (e) {
        // If it fails, try to sanitize and parse again
        console.warn("Initial JSON.parse failed. Attempting to sanitize...", e);
        // Attempt to remove trailing commas from objects and arrays
        // e.g., { "key": "value", } -> { "key": "value" }
        // e.g., [ "item1", ] -> [ "item1" ]
        const sanitized = text.replace(/,(?=\s*[}\]])/g, '');
        try {
            return JSON.parse(sanitized);
        } catch (finalError) {
            console.error("Failed to parse JSON even after sanitizing:", finalError);
            console.error("Original text:", text);
            console.error("Sanitized text:", sanitized);
            throw new Error("The AI returned a malformed JSON response that could not be automatically corrected.");
        }
    }
}


async function sleep(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
}


document.addEventListener('DOMContentLoaded', initializeApp);

// --- All other functions (event handlers, rendering, etc.) from the original file go here ---
// This includes:
// handleCashAdjustment, handleManualTrade, handleStrategyRunnerForm, startStrategyRunner, stopStrategyRunner, runStrategyTick
// createNotification, toggleNotificationPanel, renderNotifications
// renderDossierView, renderDossierChart, renderAllocationChart, renderKaitoChart, updateCountdown
// ...and so on. The logic inside them remains the same but some will call the new refactored functions.

// --- New/Updated Rendering Functions and Event Handlers from Here ---

// FIX: Change event type to SubmitEvent to access the submitter property.
function handleCashAdjustment(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const amountInput = form.elements.namedItem('cash-amount') as HTMLInputElement;
    const action = (e.submitter as HTMLButtonElement).value;

    const amount = parseFloat(amountInput.value);
    if (isNaN(amount) || amount <= 0) {
        showToast("Please enter a valid positive amount.", "error");
        return;
    }

    if (action === 'deposit') {
        state.cashBalance += amount;
        logSystemActivity(`User manually deposited ${formatCurrency(amount, state.settings.currency)}.`, true);
    } else if (action === 'withdraw') {
        if (amount > state.cashBalance) {
            showToast("Withdrawal amount cannot exceed cash balance.", "error");
            return;
        }
        state.cashBalance -= amount;
        logSystemActivity(`User manually withdrew ${formatCurrency(amount, state.settings.currency)}.`, true);
    }

    saveData();
    renderDashboard();
    amountInput.value = '';
}

// FIX: Change event type to SubmitEvent to access the submitter property.
function handleManualTrade(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const ticker = (form.elements.namedItem('manual-ticker') as HTMLInputElement).value.trim().toUpperCase();
    const shares = parseInt((form.elements.namedItem('manual-shares') as HTMLInputElement).value, 10);
    const price = parseFloat((form.elements.namedItem('manual-price') as HTMLInputElement).value);
    const action = (e.submitter as HTMLButtonElement).value;

    if (!ticker || isNaN(shares) || isNaN(price) || shares <= 0 || price <= 0) {
        showToast("Please fill all fields with valid positive numbers.", "error");
        return;
    }

    const cost = shares * price;
    const existingAsset = state.portfolio.find(a => a.ticker === ticker);
    
    const decision: AureliusTradeDecision = {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        action: action === 'add' ? 'MANUAL_ADD' : 'MANUAL_REMOVE',
        ticker: ticker,
        decisionPrice: price,
        executedPrice: price,
        shares: shares,
        reasoningPoints: [{id: 'manual_1', title: 'Manual Entry', content: `User manually ${action === 'add' ? 'added' : 'removed'} this position.`}],
        keyFindings: `Manual position adjustment by user.`
    };

    if (action === 'add') {
        if (cost > state.cashBalance) {
            showToast("Cost of trade exceeds cash balance.", "error");
            return;
        }
        state.cashBalance -= cost;

        if (existingAsset) {
            const newTotalShares = existingAsset.shares + shares;
            const newTotalCost = (existingAsset.shares * existingAsset.purchasePrice) + cost;
            existingAsset.purchasePrice = newTotalCost / newTotalShares;
            existingAsset.shares = newTotalShares;
        } else {
            const newAsset: PortfolioAsset = {
                id: Date.now(), name: `${ticker} (Manual)`, ticker: ticker,
                shares: shares, purchasePrice: price, currentPrice: price,
                yoc: 0, convictionScore: 50
            };
            state.portfolio.push(newAsset);
            hermesNexus.addTrackedTicker(ticker);
        }
        logSystemActivity(`User manually added ${shares} shares of ${ticker}.`, true);
    } else { // remove
        if (!existingAsset) {
            showToast(`You do not own any shares of ${ticker}.`, "error");
            return;
        }
        if (shares > existingAsset.shares) {
            showToast(`Cannot remove more shares than you own (${existingAsset.shares}).`, "error");
            return;
        }
        
        state.cashBalance += cost;
        existingAsset.shares -= shares;
        if (existingAsset.shares === 0) {
            state.portfolio = state.portfolio.filter(a => a.ticker !== ticker);
        }
        logSystemActivity(`User manually removed ${shares} shares of ${ticker}.`, true);
    }
    
    state.tradeLog.unshift(decision);
    saveData();
    renderDashboard();
    renderPortfolio();
    renderTradeLog();
    form.reset();
}

// FIX: Change event type to SubmitEvent to access the submitter property.
function handleStrategyRunnerForm(e: SubmitEvent) {
    e.preventDefault();
    const action = (e.submitter as HTMLButtonElement).value;
    const form = e.target as HTMLFormElement;

    state.strategyRunner.config.symbol = (form.elements.namedItem('strategy-ticker-input') as HTMLInputElement).value.trim().toUpperCase();
    state.strategyRunner.config.emaFast = parseInt((form.elements.namedItem('strategy-ema-fast') as HTMLInputElement).value, 10);
    state.strategyRunner.config.emaSlow = parseInt((form.elements.namedItem('strategy-ema-slow') as HTMLInputElement).value, 10);
    const intervalSeconds = parseInt((form.elements.namedItem('strategy-scan-interval') as HTMLInputElement).value, 10);
    state.strategyRunner.config.scanInterval = intervalSeconds * 1000;

    if (action === 'start') {
        startStrategyRunner();
    } else {
        stopStrategyRunner();
    }
}

function startStrategyRunner() {
    if (state.strategyRunner.isRunning) return;

    if (!state.strategyRunner.config.symbol || isNaN(state.strategyRunner.config.emaFast) || isNaN(state.strategyRunner.config.emaSlow) || isNaN(state.strategyRunner.config.scanInterval)) {
        showToast("Invalid strategy configuration.", "error");
        return;
    }
    
    state.strategyRunner.isRunning = true;
    state.strategyRunner.log = [`<span class="strategy-log-info">Starting EMA Crossover strategy for ${state.strategyRunner.config.symbol} every ${state.strategyRunner.config.scanInterval / 1000}s.</span>`];
    hermesNexus.addTrackedTicker(state.strategyRunner.config.symbol);
    
    if (state.strategyRunner.intervalId) clearInterval(state.strategyRunner.intervalId);
    state.strategyRunner.intervalId = window.setInterval(runStrategyTick, state.strategyRunner.config.scanInterval);
    runStrategyTick(); // Run immediately on start
    renderStrategyRunnerView();
    showToast(`Strategy runner for ${state.strategyRunner.config.symbol} started.`, "success");
}

function stopStrategyRunner() {
    if (!state.strategyRunner.isRunning) return;

    if (state.strategyRunner.intervalId) {
        clearInterval(state.strategyRunner.intervalId);
        state.strategyRunner.intervalId = null;
    }
    state.strategyRunner.isRunning = false;
    state.strategyRunner.lastSignal = null;
    state.strategyRunner.log.push(`<span class="strategy-log-info">Strategy runner stopped.</span>`);
    renderStrategyRunnerView();
    showToast(`Strategy runner stopped.`, "success");
}

async function runStrategyTick() {
    const { symbol, emaFast, emaSlow } = state.strategyRunner.config;
    const historicalData = hermesNexus.getHistoricalData(symbol);
    if (historicalData.length < emaSlow) {
        state.strategyRunner.log.push(`<span class="strategy-log-info">Waiting for sufficient data (${historicalData.length}/${emaSlow})...</span>`);
        renderStrategyRunnerView();
        return;
    }
    
    const calculateEMA = (data: any[], period: number) => {
        const k = 2 / (period + 1);
        let ema = data[0].close;
        for (let i = 1; i < data.length; i++) {
            ema = data[i].close * k + ema * (1 - k);
        }
        return ema;
    };
    
    const fastEMA = calculateEMA(historicalData.slice(-emaFast), emaFast);
    const slowEMA = calculateEMA(historicalData.slice(-emaSlow), emaSlow);
    
    let currentSignal: 'BUY' | 'SELL' | null = null;
    if (fastEMA > slowEMA) {
        currentSignal = 'BUY';
    } else {
        currentSignal = 'SELL';
    }

    if (currentSignal !== state.strategyRunner.lastSignal) {
        state.strategyRunner.lastSignal = currentSignal;
        const logClass = currentSignal === 'BUY' ? 'strategy-log-buy' : 'strategy-log-sell';
        const logMessage = `<span class="${logClass}">${new Date().toLocaleTimeString()}: ${currentSignal} signal detected for ${symbol}. Forwarding to Kaito for analysis.</span>`;
        state.strategyRunner.log.push(logMessage);

        try {
            const result = await performKaitoAnalysis(symbol);
             if (result.decision !== 'PASS' && result.fullReport) {
                updateDossier(result.fullReport);
                state.kaito.proposals.push(result.fullReport);
                const proposalMsg = `Kaito: Proposed ${result.decision} for ${symbol} based on Strategy Runner signal.`;
                logSystemActivity(proposalMsg, true);
                createNotification(proposalMsg);
                showToast(proposalMsg, "success");
            } else {
                 logSystemActivity(`Kaito reviewed ${symbol} from strategy signal and passed.`);
            }
        } catch(e) {
            console.error(e);
            logSystemActivity(`Kaito failed to analyze signal for ${symbol}.`);
        }
    }
    
    renderStrategyRunnerView();
}


function createNotification(message: string) {
    const newNotification: Notification = {
        id: Date.now(),
        message,
        timestamp: new Date().toISOString(),
        read: false,
    };
    state.notifications.unshift(newNotification);
    renderNotificationIndicator();
}

function toggleNotificationPanel() {
    if (!notificationPanel) return;
    const isHidden = notificationPanel.classList.toggle('hidden');
    if (!isHidden) {
        renderNotifications();
        // Mark all as read when opened
        state.notifications.forEach(n => n.read = true);
        saveData();
        renderNotificationIndicator();
    }
}

function renderNotifications() {
    if (!notificationList) return;
    if (state.notifications.length === 0) {
        notificationList.innerHTML = `<p class="placeholder-text">No new notifications.</p>`;
        return;
    }
    notificationList.innerHTML = state.notifications.map(n => `
        <div class="notification-item">
            <p>${n.message}</p>
            <small>${new Date(n.timestamp).toLocaleString()}</small>
        </div>
    `).join('');
}


function renderDossierView() {
    if (!dossierListPanel || !dossierDetailPanel) return;

    const sortedDossiers = Object.values(state.dossiers).sort((a, b) => a.ticker.localeCompare(b.ticker));

    dossierListPanel.innerHTML = sortedDossiers.length > 0 
        ? sortedDossiers.map(d => `
            <div class="dossier-list-item ${state.selectedDossier === d.ticker ? 'active' : ''}" data-ticker="${d.ticker}">
                <div class="dossier-list-ticker">${d.ticker}</div>
                <div class="dossier-list-name">${d.companyName}</div>
            </div>
        `).join('')
        : `<p class="placeholder-text">No dossiers created. Analyze a company to start.</p>`;
    
    const selected = state.dossiers[state.selectedDossier || ''];
    if (selected) {
        const aureliusHistory = selected.aureliusAnalysisHistory.slice().reverse();
        const kaitoHistory = selected.kaitoAnalysisHistory.slice().reverse();

        dossierDetailPanel.innerHTML = `
            <div class="card">
                <div class="dossier-header">
                    <div class="dossier-ticker">${selected.ticker}</div>
                    <h3 class="dossier-title">${selected.companyName}</h3>
                </div>
            </div>
            <div class="card">
                <div class="card-title">Historical Performance</div>
                <div class="chart-container" id="dossier-chart-container"></div>
            </div>
            <div class="card">
                <div class="dossier-metrics">
                    <div class="dossier-metric">
                        <h4>Aurelius Conviction</h4>
                        <p class="${selected.aureliusConvictionScore > 50 ? 'positive' : 'negative'}">${selected.aureliusConvictionScore}</p>
                    </div>
                    <div class="dossier-metric">
                        <h4>Kaito Signal P/L</h4>
                        <p>${selected.kaitoSignalPerformance.wins}W / ${selected.kaitoSignalPerformance.losses}L</p>
                    </div>
                </div>
            </div>
            <div class="card">
                 <h4 class="dossier-history-title">Aurelius Analysis History</h4>
                 <div class="dossier-history-log">
                    ${aureliusHistory.length > 0 ? aureliusHistory.map(h => `
                        <div class="dossier-log-item">
                            <div class="dossier-log-header">
                                <span class="dossier-log-action log-action ${h.action.toLowerCase()}">${h.action}</span>
                                <span class="dossier-log-timestamp">${new Date(h.timestamp).toLocaleDateString()}</span>
                            </div>
                            <p class="dossier-log-findings">${h.keyFindings}</p>
                        </div>
                    `).join('') : '<p class="placeholder-text">No analysis history.</p>'}
                 </div>
            </div>
             <div class="card">
                 <h4 class="dossier-history-title">Kaito Trade History</h4>
                  <div class="dossier-history-log">
                    ${kaitoHistory.length > 0 ? kaitoHistory.map(h => `
                        <div class="dossier-log-item">
                            <div class="dossier-log-header">
                                <span class="dossier-log-action log-action ${h.action.toLowerCase().replace('_', '')}">${h.action.replace('_', ' ')}</span>
                                <span class="dossier-log-timestamp">${new Date(h.timestamp).toLocaleDateString()}</span>
                            </div>
                            <p class="dossier-log-findings">${h.keyFindings}</p>
                        </div>
                    `).join('') : '<p class="placeholder-text">No trade history.</p>'}
                 </div>
            </div>
        `;
        renderDossierChart(selected.ticker);
    } else {
        dossierDetailPanel.innerHTML = `<p class="placeholder">Select a company from the list to view its dossier.</p>`;
    }
}

function renderDossierChart(ticker: string | null) {
    if (!ticker) return;
    const container = document.getElementById('dossier-chart-container');
    if (!container) return;

    const data = hermesNexus.getHistoricalData(ticker);
    if (!data || data.length === 0) {
        container.innerHTML = `<p class="placeholder">No historical data available for ${ticker}.</p>`;
        return;
    }

    if (state.dossierChart) {
        state.dossierChart.remove();
        state.dossierChart = null;
    }
    
    const colors = getChartColors();
    const chart = createChart(container, {
        layout: {
            background: { type: ColorType.Solid, color: 'transparent' },
            textColor: colors.textColor,
        },
        grid: {
            vertLines: { color: colors.gridColor },
            horzLines: { color: colors.gridColor },
        },
    }) as ChartWithCandlestick;

    const candleSeries = chart.addCandlestickSeries({
        upColor: colors.accentGreen,
        downColor: colors.accentRed,
        borderDownColor: colors.accentRed,
        borderUpColor: colors.accentGreen,
        wickDownColor: colors.accentRed,
        wickUpColor: colors.accentGreen,
    });
    candleSeries.setData(data);
    chart.timeScale().fitContent();
    state.dossierChart = chart;
}

function renderKaitoChart() {
    if (!kaitoChartContainer) return;

    if (state.kaito.chart) {
        state.kaito.chart.remove();
        state.kaito.chart = null;
    }

    if (!state.kaito.selectedTicker) {
        kaitoChartContainer.innerHTML = `<p class="placeholder">Select a position or proposal to visualize the trade plan.</p>`;
        kaitoChartTitle.textContent = `Trade Visualizer`;
        return;
    }

    const [ticker, idStr] = state.kaito.selectedTicker.split('-');
    const id = parseInt(idStr, 10);

    const position = state.kaito.openPositions.find(p => p.id === id);
    const proposal = state.kaito.proposals.find(p => p.id === id);

    const tradeData = position || proposal;
    if (!tradeData) {
        kaitoChartContainer.innerHTML = `<p class="placeholder">Could not find data for ${ticker}.</p>`;
        return;
    }

    kaitoChartTitle.textContent = `${ticker} Trade Plan`;
    const historicalData = hermesNexus.getHistoricalData(ticker);

    const colors = getChartColors();
    const chart = createChart(kaitoChartContainer, {
        layout: { background: { type: 'solid', color: 'transparent' }, textColor: colors.textColor },
        grid: { vertLines: { color: colors.gridColor }, horzLines: { color: colors.gridColor } },
        handleScroll: true,
        handleScale: true,
        crosshair: {
            mode: CrosshairMode.Normal,
            vertLine: {
                color: colors.crosshairColor,
                style: LineStyle.Dashed,
            },
            horzLine: {
                color: colors.crosshairColor,
                style: LineStyle.Dashed,
            }
        },
    }) as ChartWithCandlestick;

    const candleSeries = chart.addCandlestickSeries({
        upColor: colors.accentGreen,
        downColor: colors.accentRed,
        borderDownColor: colors.accentRed,
        borderUpColor: colors.accentGreen,
        wickDownColor: colors.accentRed,
        wickUpColor: colors.accentGreen,
    });
    candleSeries.setData(historicalData);
    chart.timeScale().fitContent();

    const tradePlan = 'tradePlan' in tradeData ? tradeData.tradePlan : null;
    if (tradePlan) {
        const entryPrice = position ? position.entryPrice : tradePlan.entry;

        candleSeries.createPriceLine({
            price: entryPrice,
            color: '#00B0FF',
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: `ENTRY ${formatCurrency(entryPrice, state.settings.currency)}`,
        });

        candleSeries.createPriceLine({
            price: tradePlan.stopLoss,
            color: '#FF5252',
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `STOP ${formatCurrency(tradePlan.stopLoss, state.settings.currency)}`,
        });

        candleSeries.createPriceLine({
            price: tradePlan.takeProfit,
            color: '#00E676',
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `PROFIT ${formatCurrency(tradePlan.takeProfit, state.settings.currency)}`,
        });
    }

    // Tooltip Logic
    chart.subscribeCrosshairMove(param => {
        if (!param.time || !param.point || !chartTooltip || !kaitoChartContainer) {
            if (chartTooltip) chartTooltip.style.display = 'none';
            return;
        }

        const data = param.seriesData.get(candleSeries);
        if (!data) {
            chartTooltip.style.display = 'none';
            return;
        }

        const { time, open, high, low, close, volume } = data as any;

        chartTooltip.style.display = 'block';
        chartTooltip.innerHTML = `
            <div style="font-weight: 600; margin-bottom: 0.5rem;">${time}</div>
            <div style="font-size: 0.8rem; display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 0.75rem;">
                <span>O:</span> <span style="text-align: right;">${open.toFixed(2)}</span>
                <span>H:</span> <span style="text-align: right;">${high.toFixed(2)}</span>
                <span>L:</span> <span style="text-align: right;">${low.toFixed(2)}</span>
                <span>C:</span> <span style="text-align: right;">${close.toFixed(2)}</span>
                <span>V:</span> <span style="text-align: right;">${volume ? `${(volume / 1000).toFixed(1)}k` : 'N/A'}</span>
            </div>
        `;

        const chartRect = kaitoChartContainer.getBoundingClientRect();
        const tooltipWidth = chartTooltip.offsetWidth;
        const tooltipHeight = chartTooltip.offsetHeight;

        let left = chartRect.left + param.point.x + 15;
        if (left + tooltipWidth > chartRect.right) {
            left = chartRect.left + param.point.x - tooltipWidth - 15;
        }

        let top = chartRect.top + param.point.y + 15;
        if (top + tooltipHeight > chartRect.bottom) {
            top = chartRect.top + param.point.y - tooltipHeight - 15;
        }

        chartTooltip.style.left = `${left}px`;
        chartTooltip.style.top = `${top}px`;
    });

    state.kaito.chart = chart;
}


function renderAllocationChart() {
    if (!allocationChartEl) return;
    const aureliusValue = state.portfolio.reduce((sum, asset) => sum + asset.currentPrice * asset.shares, 0);
    const kaitoValue = state.kaito.openPositions.reduce((sum, pos) => sum + (pos.entryPrice * pos.shares), 0); // Using cost basis for allocation
    const totalEquity = aureliusValue + state.cashBalance + state.kaito.openPositions.reduce((pnl, pos) => pnl + pos.pnl, 0);

    if (totalEquity === 0) {
        allocationChartEl.innerHTML = `<p class="placeholder">No assets to display.</p>`;
        return;
    }

    const allocations = [
        { name: 'Aurelius Holdings', value: aureliusValue, color: 'var(--accent-primary)' },
        { name: 'Kaito Trading', value: kaitoValue, color: 'var(--kaito-accent-primary)' },
        { name: 'Cash', value: state.cashBalance, color: 'var(--text-secondary)' }
    ];

    const conicGradient = allocations.reduce((acc, curr, i, arr) => {
        const start = i > 0 ? arr.slice(0, i).reduce((sum, a) => sum + (a.value / totalEquity), 0) * 360 : 0;
        const end = start + (curr.value / totalEquity) * 360;
        return `${acc}, ${curr.color} ${start}deg ${end}deg`;
    }, '');

    allocationChartEl.innerHTML = `
        <div class="pie-chart" style="background: conic-gradient(${conicGradient})"></div>
        <div class="pie-chart-legend">
            ${allocations.map(a => `
                <div class="legend-item">
                    <span class="legend-color" style="background-color: ${a.color}"></span>
                    <span class="legend-label">${a.name}</span>
                    <span class="legend-value">${((a.value / totalEquity) * 100).toFixed(1)}%</span>
                </div>
            `).join('')}
        </div>
    `;
}

function updateCountdown() {
    const countdownEl = document.getElementById('status-countdown');
    if (!countdownEl) return;

    if (!state.isLoopActive || state.nextLoopExecutionTime === 0) {
        countdownEl.textContent = '--:--:--';
        return;
    }

    const now = Date.now();
    const distance = state.nextLoopExecutionTime - now;

    if (distance < 0) {
        countdownEl.textContent = '00:00:00';
        return;
    }

    const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((distance % (1000 * 60)) / 1000);

    countdownEl.textContent = 
        `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

// --- Analytics Functions ---
function calculatePerformanceAnalytics() {
    // 1. Calculate Daily Returns
    const returns = [];
    for (let i = 1; i < state.equityHistory.length; i++) {
        const prev = state.equityHistory[i-1].value;
        const curr = state.equityHistory[i].value;
        if (prev !== 0) {
            returns.push((curr - prev) / prev);
        }
    }
    if (returns.length < 2) return;

    // 2. Sharpe Ratio
    const riskFreeRate = parseFloat(state.onyx.yieldCurveData.find(d => d.maturity.includes('3 Mo'))?.rate || '5.0') / 100;
    const dailyRiskFreeRate = (1 + riskFreeRate)**(1/252) - 1;
    const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const excessReturns = returns.map(r => r - dailyRiskFreeRate);
    const meanExcessReturn = excessReturns.reduce((a, b) => a + b, 0) / excessReturns.length;
    const stdDev = Math.sqrt(returns.map(x => Math.pow(x - meanReturn, 2)).reduce((a, b) => a + b) / returns.length);
    state.analytics.sharpeRatio = stdDev > 0 ? (meanExcessReturn / stdDev) * Math.sqrt(252) : 0;
    
    // 3. Max Drawdown
    let peak = -Infinity;
    let maxDrawdown = 0;
    for (const point of state.equityHistory) {
        if (point.value > peak) {
            peak = point.value;
        }
        const drawdown = (peak - point.value) / peak;
        if (drawdown > maxDrawdown) {
            maxDrawdown = drawdown;
        }
    }
    state.analytics.maxDrawdown = maxDrawdown;

    // 4. Calmar Ratio
    const annualizedReturn = ((1 + meanReturn)**252) - 1;
    state.analytics.calmarRatio = maxDrawdown > 0 ? annualizedReturn / maxDrawdown : 0;

    // 5. Kaito Stats (FIXED LOGIC)
    const kaitoTrades = state.tradeLog.filter(t => 'tradePlan' in t) as KaitoTradeDecision[];
    kaitoTrades.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()); // sort oldest to newest

    let wins = 0;
    let losses = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    const openPositions = new Map<string, KaitoTradeDecision>(); // Map ticker to open trade

    for (const trade of kaitoTrades) {
        if (trade.action === 'LONG' || trade.action === 'SHORT') {
            // If there's already an open position for this ticker, treat it as closed (e.g., reversal)
            // For simplicity in this simulation, we assume the last signal is the one acted upon.
            openPositions.set(trade.ticker, trade);
        } else if (trade.action === 'CLOSE_TRADE') {
            const openingTrade = openPositions.get(trade.ticker);
            // Ensure we have both opening and closing trades with executed prices to calculate PnL
            if (openingTrade && openingTrade.executedPrice && trade.executedPrice) {
                const pnl = (trade.executedPrice - openingTrade.executedPrice) * openingTrade.shares * (openingTrade.action === 'LONG' ? 1 : -1);
                if (pnl > 0) {
                    wins++;
                    grossProfit += pnl;
                } else {
                    losses++;
                    grossLoss += Math.abs(pnl);
                }
                openPositions.delete(trade.ticker); // Mark the position as closed
            }
        }
    }
    
    state.analytics.kaitoWinLossRatio = losses > 0 ? wins / losses : wins > 0 ? Infinity : 0;
    state.analytics.kaitoProfitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
}

function renderAnalyticsView() {
    if (!analyticsKpiContent || !analyticsKaitoStatsContent) return;

    const { sharpeRatio, maxDrawdown, calmarRatio, kaitoWinLossRatio, kaitoProfitFactor } = state.analytics;

    analyticsKpiContent.innerHTML = `
        <div>
            <span class="metric-label">Sharpe Ratio</span>
            <p class="card-metric ${sharpeRatio >= 1 ? 'positive' : (sharpeRatio > 0 ? '' : 'negative')}">${sharpeRatio.toFixed(2)}</p>
        </div>
        <div>
            <span class="metric-label">Max Drawdown</span>
            <p class="card-metric negative">${(maxDrawdown * 100).toFixed(2)}%</p>
        </div>
        <div>
            <span class="metric-label">Calmar Ratio</span>
            <p class="card-metric ${calmarRatio >= 1 ? 'positive' : (calmarRatio > 0 ? '' : 'negative')}">${calmarRatio.toFixed(2)}</p>
        </div>
    `;

    analyticsKaitoStatsContent.innerHTML = `
        <div>
            <span class="metric-label">Win/Loss Ratio</span>
            <p class="card-metric ${kaitoWinLossRatio >= 1 ? 'positive' : 'negative'}">${isFinite(kaitoWinLossRatio) ? kaitoWinLossRatio.toFixed(2) : 'N/A'}</p>
        </div>
        <div>
            <span class="metric-label">Profit Factor</span>
            <p class="card-metric ${kaitoProfitFactor >= 1 ? 'positive' : 'negative'}">${isFinite(kaitoProfitFactor) ? kaitoProfitFactor.toFixed(2) : 'N/A'}</p>
        </div>
    `;

    renderBenchmarkChart();
}

function renderBenchmarkChart() {
    if (!analyticsBenchmarkChartEl) return;
    if (state.equityHistory.length < 2) {
        analyticsBenchmarkChartEl.innerHTML = `<p class="placeholder">Not enough data for benchmark comparison.</p>`;
        return;
    }
    
    if (state.benchmarkChart) {
        state.benchmarkChart.remove();
        state.benchmarkChart = null;
    }

    const spyData = hermesNexus.getHistoricalData('SPY');
    const portfolioStartDate = state.equityHistory[0].time;
    const spyStartIndex = spyData.findIndex(d => d.time >= portfolioStartDate);
    
    if (spyStartIndex === -1) {
        analyticsBenchmarkChartEl.innerHTML = `<p class="placeholder">Benchmark data not available for the portfolio's date range.</p>`;
        return;
    }

    const initialPortfolioValue = state.equityHistory[0].value;
    const initialSpyValue = spyData[spyStartIndex].close;

    const portfolioNormalized = state.equityHistory.map(d => ({
        time: d.time,
        value: (d.value / initialPortfolioValue) * 100
    }));

    const spyNormalized = spyData.slice(spyStartIndex).map(d => ({
        time: d.time,
        value: (d.close / initialSpyValue) * 100
    }));

    const colors = getChartColors();
    const chart = createChart(analyticsBenchmarkChartEl, {
        layout: { background: { type: ColorType.Solid, color: colors.backgroundColor }, textColor: colors.textColor },
        grid: { vertLines: { color: colors.gridColor }, horzLines: { color: colors.gridColor } },
        rightPriceScale: { borderColor: colors.gridColor },
        timeScale: { borderColor: colors.gridColor },
    }) as ChartWithLine;

    const portfolioSeries = chart.addLineSeries({ color: colors.lineColor, title: 'Portfolio' });
    portfolioSeries.setData(portfolioNormalized);

    const spySeries = chart.addLineSeries({ color: '#00B0FF', title: 'SPY' });
    spySeries.setData(spyNormalized);

    chart.timeScale().fitContent();
    state.benchmarkChart = chart;
}