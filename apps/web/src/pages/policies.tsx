import { Link, useRouterState } from '@tanstack/react-router'
import { HelpDocument } from '@/components/help-document'
import { policyDocuments } from '@/data/policies'
import { SUPPORT_EMAIL, supportEmailLink } from '@/lib/help-navigation'
import './support.css'

export function PolicyPage() {
  const path = useRouterState({ select: state => state.location.pathname.replace(/\/$/, '') })
  const policy = policyDocuments.find(item => item.path === path)
  if (!policy) return <p>Policy not found. <Link to="/help">Open the help centre</Link>.</p>
  return <div className="help-centre">
    <nav aria-label="Breadcrumb" className="help-breadcrumb"><Link to="/help">Help centre</Link><span aria-hidden="true">/</span><span>{policy.title}</span></nav>
    <HelpDocument {...policy} kind="Flow policies" />
  </div>
}

export function ContactPage() {
  return <div className="help-centre">
    <nav aria-label="Breadcrumb" className="help-breadcrumb"><Link to="/help">Help centre</Link><span aria-hidden="true">/</span><span>Contact</span></nav>
    <HelpDocument title="Contact Flow" summary="Account help, feedback, privacy and safety concerns all start here." kind="Support" sections={[
      { id: 'email', title: 'Email us', paragraphs: [
        `Write to ${SUPPORT_EMAIL}. Choose a topic below to open an email with a useful subject. These links open your mail app; they do not send anything automatically. If they do not open, copy the address into your email service.`,
        'Support is not monitored continuously. Keep a copy of your email and reply in the same thread if you need to add information. Flow is not an emergency service.',
      ], links: [
        { label: 'Account help or a bug report', href: supportEmailLink('Account help or bug report') },
        { label: 'Report harmful content or request a review', href: supportEmailLink('Safety report or review request') },
        { label: 'Privacy question or complaint', href: supportEmailLink('Privacy request') },
        { label: 'Request data access, correction or account deletion', href: supportEmailLink('Data access, correction or deletion') },
        { label: 'Report an accessibility barrier', href: supportEmailLink('Accessibility feedback') },
      ] },
      { id: 'include', title: 'What to include', bullets: [
        'The page URL or item link, and what you were trying to do.',
        'The steps you tried, the result you expected and what actually happened.',
        'Your device and browser, any error text and the approximate time.',
        'A cropped screenshot if it helps explain the problem. Remove unrelated conversations, financial information and other personal details.',
      ], note: 'Never send a password, one-time sign-in code, confirmation link, full card details or an identity document in your first message. We will explain any account verification needed.' },
      { id: 'privacy', title: 'How support information is used', paragraphs: [
        'Your email address, message and attachments are used to investigate and respond to your request. They are handled by Flow and the email and hosting providers involved, which can process information outside Australia. Include only what is needed. The Privacy policy explains storage, sharing and your choices.',
      ], links: [{ label: 'Read the Privacy policy', href: '/privacy' }] },
      { id: 'routes', title: 'Other routes to help', links: [
        { label: 'Sign-in troubleshooting', href: '/help/sign-in-help' },
        { label: 'Reporting, muting and blocking', href: '/help/report-block' },
        { label: 'Data and account deletion requests', href: '/help/data-requests' },
        { label: 'eSafety reporting options in Australia', href: 'https://www.esafety.gov.au/report' },
      ], paragraphs: ['For a transaction problem, contact the seller and relevant payment provider. Flow does not process the payment or provide payment protection. For immediate danger, contact local emergency services.'] },
    ]} />
  </div>
}
