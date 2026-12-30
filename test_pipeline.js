const fs = require('fs');

// Read app.js and evaluate algorithms
const appJs = fs.readFileSync('c:/Users/yalav/OneDrive/Desktop/CFP/app.js', 'utf8');

// Simple execution test
const testInput = `Return-Path: <support@rnicrosoft.com>
From: "Microsoft IT Department" <support@rnicrosoft.com>
Subject: Urgent: Your password expires today!
Body: Click here to reset your password immediately: [Internal Portal](https://evil-phishing-site.xyz)`;

// Mock functions from app.js logic
function levenshteinDistance(a, b) {
    const matrix = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
    for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
    for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            matrix[i][j] = Math.min(
                matrix[i - 1][j] + 1,
                matrix[i][j - 1] + 1,
                matrix[i - 1][j - 1] + cost
            );
        }
    }
    return matrix[a.length][b.length];
}

const KNOWN_DOMAINS = ['microsoft.com', 'google.com', 'apple.com', 'github.com', 'amazon.com', 'paypal.com'];
const MOCK_THREAT_INTEL = ['evil-phishing-site.xyz', 'malicious.link'];
const URGENCY_KEYWORDS = ['urgent', 'immediately', 'expires today', 'suspend your account'];

function detectTyposquatting(domain) {
    domain = domain.toLowerCase().trim();
    for (let legit of KNOWN_DOMAINS) {
        if (domain === legit) return { isLookalike: false, matchedDomain: legit, distance: 0 };
        const dist = levenshteinDistance(domain, legit);
        const visualMatch = (domain.includes('rnicrosoft') || domain.includes('g00gle'));
        if ((dist > 0 && dist <= 3 && domain.length > 5) || visualMatch) {
            return { isLookalike: true, matchedDomain: legit, distance: dist };
        }
    }
    return { isLookalike: false, matchedDomain: null, distance: 99 };
}

function parseEmail(raw) {
    let subject = 'N/A', claimedSender = 'N/A', actualSender = 'N/A', returnPath = 'N/A', body = raw;
    const lines = raw.split('\n');
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.toLowerCase().startsWith('return-path:')) {
            returnPath = line.replace(/return-path:\s*/i, '').replace(/[<>]/g, '').trim();
        } else if (line.toLowerCase().startsWith('from:')) {
            const fromStr = line.replace(/from:\s*/i, '').trim();
            const nameMatch = fromStr.match(/"([^"]+)"|([^<]+)/);
            if (nameMatch) claimedSender = (nameMatch[1] || nameMatch[2]).trim();
            const emailMatch = fromStr.match(/<([^>]+)>/);
            if (emailMatch) actualSender = emailMatch[1].trim();
        } else if (line.toLowerCase().startsWith('subject:')) {
            subject = line.replace(/subject:\s*/i, '').trim();
        } else if (line.toLowerCase().startsWith('body:')) {
            body = lines.slice(i).join('\n').replace(/^body:\s*/i, '').trim();
            break;
        }
    }
    if (actualSender === 'N/A' && returnPath !== 'N/A') actualSender = returnPath;
    const domain = actualSender.includes('@') ? actualSender.split('@')[1].toLowerCase() : '';
    return { subject, claimedSender, actualSender, returnPath, domain, body, bodyPreview: body.substring(0, 100) };
}

function analyzeDomain(parsed) {
    const typosquatResult = detectTyposquatting(parsed.domain);
    let reputation = typosquatResult.isLookalike ? 'Lookalike' : 'Legitimate';
    let spfDkimDmarc = typosquatResult.isLookalike ? 'Fail' : 'Pass';
    let reasoning = typosquatResult.isLookalike 
        ? `The domain '${parsed.domain}' is a lookalike of '${typosquatResult.matchedDomain}'.` 
        : `Domain '${parsed.domain}' is verified.`;
    return { domain: parsed.domain, displayDomainMismatch: typosquatResult.isLookalike ? 'Mismatch' : 'Match', reputation, spfDkimDmarc, reasoning };
}

function analyzeLinks(body) {
    const markdownLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g;
    const links = [];
    let match, mismatchDetected = false, threatIntelCheck = 'Clean', mismatchExamples = [];
    while ((match = markdownLinkRegex.exec(body)) !== null) {
        const displayText = match[1], destUrl = match[2];
        links.push({ displayText, destUrl });
        if (displayText.toLowerCase().includes('portal') || displayText.toLowerCase().includes('http')) {
            if (!destUrl.toLowerCase().includes(displayText.toLowerCase())) {
                mismatchDetected = true;
                mismatchExamples.push(`Display Text: "${displayText}" -> Destination: "${destUrl}"`);
            }
        }
        for (let malicious of MOCK_THREAT_INTEL) {
            if (destUrl.toLowerCase().includes(malicious)) threatIntelCheck = 'Malicious';
        }
    }
    return { count: links.length, mismatchDetected: mismatchDetected ? 'Yes' : 'No', mismatchExamples, threatIntelCheck };
}

function calculateConfidenceScore(parsed, domainAuth, linkAnalysis) {
    let score = 10;
    const fullText = (parsed.subject + ' ' + parsed.body).toLowerCase();
    let urgencyDetected = false;
    for (let phrase of URGENCY_KEYWORDS) {
        if (fullText.includes(phrase)) { urgencyDetected = true; score += 20; break; }
    }
    if (domainAuth.reputation === 'Lookalike') score += 40;
    if (domainAuth.spfDkimDmarc === 'Fail') score += 15;
    if (linkAnalysis.mismatchDetected === 'Yes') score += 20;
    if (linkAnalysis.threatIntelCheck === 'Malicious') score += 35;
    score = Math.min(98, score);
    let tier = score >= 90 ? 'High' : (score >= 60 ? 'Medium' : 'Low');
    return { urgencyDetected: urgencyDetected ? 'Yes' : 'No', score, tier };
}

function determineResponseAction(scoring, parsed, domainAuth) {
    return {
        decision: scoring.tier === 'High' ? 'Auto-Quarantine' : 'Flag for Human Review',
        actionTaken: 'Email automatically removed from inbox and routed to SOC Secure Isolation Vault. Sender domain temporarily added to perimeter blocklist.',
        userNotification: `Subject: Security Alert: Suspected Phishing Email Quarantined\n\nDear User,\n\nAn incoming email with the subject "${parsed.subject}" from "${parsed.claimedSender}" (${parsed.actualSender}) was flagged as high-confidence phishing (Confidence: ${scoring.score}%) and has been automatically quarantined to safeguard your account.\n\nReason: Detected typosquatted domain '${domainAuth.domain}' and malicious link destinations.\n\nNo further action is required on your part. If you believe this email is legitimate, please contact Security Operations.`,
        humanApproval: scoring.tier === 'High' ? 'Not Required' : 'Required'
    };
}

const parsed = parseEmail(testInput);
const domainAuth = analyzeDomain(parsed);
const linkAnalysis = analyzeLinks(parsed.body);
const scoring = calculateConfidenceScore(parsed, domainAuth, linkAnalysis);
const responseAction = determineResponseAction(scoring, parsed, domainAuth);

console.log("=== PARSED ===", parsed);
console.log("=== DOMAIN ===", domainAuth);
console.log("=== LINKS ===", linkAnalysis);
console.log("=== SCORING ===", scoring);
console.log("=== ACTION ===", responseAction);
