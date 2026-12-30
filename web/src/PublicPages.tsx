import { useEffect } from 'react'
import './public.css'
import { SiteNav, useAccountLink } from './SiteNav'

const sellerName = import.meta.env.VITE_SELLER_NAME?.trim() || 'Ajit Shukla'
const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || 'support@shaadiplannerpro.com'
const supportWhatsApp = '919653176548'

export const publicPages = {
  '/privacy': 'Privacy Policy',
  '/terms': 'Terms of Service',
  '/refunds': 'Refund Policy',
  '/contact': 'Contact & Support',
} as const

export function PublicFooter() {
  const account = useAccountLink()
  return <footer className="public-footer">
    <a href="/">Shaadi Planner Pro</a>
    <nav aria-label="Product information">
      <a href={account.href}>{account.label}</a>
      <a href="/shop">Shop</a>
      <a href="/blog/">Wedding guides</a>
      <a href="/for-wedding-planners">For wedding planners</a>
      <a href="/shop/purchase">Find a purchase</a>
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/refunds">Refunds</a>
      <a href="/contact">Contact</a>
    </nav>
  </footer>
}

export { PublicHome } from './home/Home'

export function PublicInfoPage({ path }: { path: keyof typeof publicPages }) {
  const title = publicPages[path]
  useEffect(() => {
    document.title = title + ' | Shaadi Planner Pro'
  }, [title])

  return <main className="public-shell public-document">
    <SiteNav />
    <h1>{title}</h1>
    {path === '/privacy' ? <>
      <h2>Information used by the planner</h2>
      <p>For shop orders, we store your checkout email, product, order and payment references, amount and payment date. We record checkout openings, dismissals, failed payment attempts and processed refunds to understand checkout issues. We use them to confirm purchases, email receipts and restore downloads. Razorpay processes your payment details and our email provider delivers your receipt.</p>
      <p>Unless you switch off Meta ad measurement, we use Meta’s pixel for visits to the public storefront and demo, product views, and checkout starts. For Family Pass checkout starts and confirmed purchases we share the product, price, currency, an order event identifier, a hashed receipt email and available Meta browser or ad-click identifiers. We use the browser user agent for matching and keep campaign labels with the order. Campaign context can carry across tabs for seven days. You can change your choice at any time using Privacy choices at the bottom of the storefront.</p>
      <p>Google sign-in provides basic account information. The planner uses your Google account identifier and display name to create your account and show your name in the workspace. We store your verified Google email for private account administration. If you tick “Email me one reminder” in the invitation studio, we also use it to send you that one email, through Amazon SES. Untick the box to cancel it. If you start an invitation, we may also email you once, personally, to ask for feedback about it. You don’t have to reply, and we won’t write again about it unless you do. A session cookie keeps you signed in.</p>
      <p>If you submit a professional pilot request, we store your business name, approximate annual wedding volume, verified account email and, if you add one, your phone number so our team can review your request and contact you about pilot access. We retain review decisions and notification delivery status. If pilot email notifications are enabled, we send transactional request and decision updates to your verified Google email; this is not a marketing subscription. We also record authenticated professional workspace visit dates and, for each agency, its owner and staff contact details and totals such as its number of weddings and guests, for private product administration and support. If Site analytics is enabled, the professional public pages can retain sanitized campaign labels (UTM source, medium and campaign) in this browser tab, eligible for attribution for up to 24 hours. On your first observed signed-in professional visit, those labels may be associated with your account for aggregate campaign reporting. Professional campaign attribution does not collect ad click identifiers, raw page URLs or contact information. We do not send your account, organization or client details to Google Analytics. You can opt out of new campaign attribution using Privacy choices; contact support for a deletion request. You can contact support for privacy or deletion requests.</p>
      <p>Unless you switch off Site analytics, we use Google Analytics to measure visits to wedding guides, the public home page, storefront and payment pages and to see which campaigns brought visitors. When you start a payment inside the invitation studio, we record that checkout too, with the product and price but not your wedding details. Guide analytics counts reading, sharing, copying, calculator use and product clicks. We can associate the first guide in a tab with later storefront actions for up to 24 hours. We do not send your calculator amounts, checklist selections or message text to analytics. Checklist ticks stay on this browser until cleared. Use the analytics button on a guide or Privacy choices on the storefront to change your choice.</p>
      <p>When you upload a workbook or enter wedding details, the planner processes the information you provide. This can include guest names, phone numbers, RSVPs, travel details, room assignments, tasks, and budget records.</p>
      <p>A wedding planner can save phone numbers for their business, their staff and their clients. These are optional. Their staff can see the business number, and we may use it to contact the planner about their account. Only the business’s owner sees staff and client numbers in the planner.</p>
      <p>If you use microphone dictation, your browser may send audio to its speech recognition service. The planner receives the resulting text and saves it when you submit the form. You can type instead.</p>
      <h2>Who can see wedding information</h2>
      <p>Access depends on the role an organizer grants within the wedding. Owners and co-organizers can work with guest and logistics records. Family members have limited access to their wedding’s planning tools. Owners can download an Excel snapshot, and organizers can print planning lists. Copies can be shared with people outside the planner.</p>
      <h2>The Couple Page</h2>
      <p>If the couple turns on their Couple Page, a family can open it from its own RSVP link. We store what the family does there: the side it picks, its wishes and song requests with the name typed on each, its emoji reactions, its song votes, its quiz answers and whether it found the groom’s shoes in the game.</p>
      <p>Other invited families can see each wish and song request with the name on it, and the side picked by the family that wrote a wish. For reactions, song votes and quiz answers they see only how many families chose each one. Organizers also see which family’s link each wish and song request came from. They can hide any of them, and can choose to read each one before other families do.</p>
      <p>The couple can also make a public link to the page. Anyone with that link can see what the couple wrote about themselves, the wedding date, the score and how many families are on each side. If a wedding planner adds their name and logo to the wedding’s guest pages, it shows those too. It doesn’t show wishes, song requests, guests’ names or the quiz.</p>
      <p>While its RSVP link works and the couple keeps the page and its wishes on, a family can remove any of its own wishes that isn’t hidden, and take back its reactions. While songs are on, it can remove its own song requests in the same way, and take back its votes until the end of the wedding day. While the contest is on, it can switch sides until the end of the wedding day. It can’t change a quiz answer. Turning off the page, its wishes or its songs doesn’t delete anything. Hiding a wish or a song request takes it off the page without deleting it. To have a wish or anything else from the page deleted, use <a href="/contact">Contact & Support</a>. Everything on the page is removed with the rest of the wedding, as described below.</p>
      <h2>Imports and retention</h2>
      <p>Unconfirmed import previews expire after 30 minutes and are cleared automatically. After confirmation, imported records remain in the wedding’s import history. The planner uses Railway to host its application and database.</p>
      <p>For a Family Pass wedding, access lasts through the 90th day after the wedding, in the wedding's time zone. The live workspace and the guest records it contains are then scheduled for removal. A fully refunded wedding can be removed sooner as described in the <a href="/refunds">Refund Policy</a>.</p>
      <p>An invitation you write before signing in stays in your browser. It is sent to us only when you sign in and save it. Use “Start again” in the editor to clear it.</p>
      <p>An organizer can make a preview link to an invitation that isn’t published. Anyone with the link can see the saved draft, without contacts, until the organizer turns it off or 7 days pass.</p>
      <p>A free invitation draft that hasn’t been paid for is removed 60 days after it was created, or 91 days after the wedding date if that comes first. With the Invitation Pack, it follows the same schedule as a Family Pass wedding. So does a wedding that a wedding planner makes with one of their credits.</p>
      <p>Payment and order records are kept separately for receipts, support and accounting. Wedding data in provider backups may remain until those backups rotate out.</p>
      <h2>Corrections and deletion requests</h2>
      <p>Contact the wedding organizer to correct details they entered about you, or use <a href="/contact">Contact & Support</a> for privacy and deletion requests.</p>
    </> : path === '/terms' ? <>
      <h2>Using the planner</h2>
      <p>Shaadi Planner Pro is operated by {sellerName}. It helps organizers manage wedding records, coordinate logistics and share planning tasks with invited members. Sign-in is required to manage a wedding.</p>
      <h2>Wedding records and sharing</h2>
      <p>Upload only information you’re permitted to use for wedding planning. Invite people who should have access, and review guest information before printing, exporting or sharing it. Confirm arrangements such as pickup times, rooms and vendor commitments with the people responsible for them.</p>
      <h2>Access and copies</h2>
      <p>The Family Pass is a one-time payment for one wedding and its functions. After payment is confirmed, the pass appears in wedding setup for the Google account used to purchase it. You can create a wedding from your private draft or import a supported workbook. Guests can reply through their private links.</p>
      <p>Access lasts through the 90th day after the wedding in its time zone. The owner can export the plan until access ends. Guest links can expire earlier, as shown when you share them. Contact support before the current access deadline if your wedding is postponed.</p>
      <p>The Invitation Pack is a one-time payment for the digital invitation of one wedding. You can design an invitation and make preview videos for free. The pack lets you publish that invitation, share it by link, and download its WhatsApp videos without the preview mark. It doesn’t include household RSVP links or the rest of the planner. Access lasts through the 90th day after the wedding in its time zone, and the invitation’s share link stops working when access ends.</p>
      <p>An Invitation Pack wedding can be upgraded to the Family Pass for the difference in price. The same wedding gets the full planner, and its access deadline doesn’t change.</p>
      <p>See the <a href="/refunds">Refund Policy</a> for eligibility and what happens to your workspace after a full refund.</p>
      <p>For help with an account or a wedding, see <a href="/contact">Contact & Support</a>.</p>
    </> : path === '/refunds' ? <>
      <h2>Request a refund</h2>
      <p>Contact <a href={'mailto:' + supportEmail}>{supportEmail}</a> with your receipt reference and the reason for the request. Request a refund within seven days of purchase if your Family Pass is unused, or if you haven’t yet published the invitation or downloaded a video made with your Invitation Pack. Contact us about duplicate payments, activation problems or service issues even if you have already created a wedding. Approved refunds are returned to the original payment method.</p>
      <h2>After a full refund</h2>
      <p>An unused pass can no longer be activated. For an activated wedding, editing and all guest and collaborator access end. The owner can export the workbook from My weddings for 30 days from the refund, or until the original access deadline if that comes first. The live workspace is then scheduled for removal.</p>
      <p>After a full refund of an Invitation Pack, the invitation can no longer be edited or published, its share link stops working, and the wedding is scheduled for removal.</p>
      <p>A Family Pass upgrade can be refunded within seven days of purchase if no guests have been added to the wedding since the upgrade. After a full refund of the upgrade, the wedding goes back to an Invitation Pack wedding: the invitation and its link keep working, and planner records are kept but can’t be opened. If the Invitation Pack itself is refunded, its upgrade is refunded with it.</p>
      <p>This policy applies to the Family Pass, the Invitation Pack and the Family Pass upgrade. Any rights that apply under applicable law continue to apply.</p>
    </> : <>
      <h2>Get help with the planner</h2>
      <p>Shaadi Planner Pro is operated by {sellerName}.</p>
      <p>Email <a href={'mailto:' + supportEmail}>{supportEmail}</a> for support or privacy requests.</p>
      <p>Or message us on <a href={'https://wa.me/' + supportWhatsApp} target="_blank" rel="noreferrer">WhatsApp at +91 96531 76548</a>.</p>
      <h2>What to include in a request</h2>
      <ul>
        <li><strong>Workbook import.</strong> Include the workbook version, tab name and row number from the import review.</li>
        <li><strong>Account access.</strong> Describe the step where sign-in or joining a wedding stopped.</li>
        <li><strong>Privacy requests.</strong> Say whether you’re requesting access, correction or deletion and whether you’re an organizer or guest.</li>
      </ul>
      <p>Leave guest lists, phone numbers, passwords and invitation codes out of your initial message.</p>
    </>}
  </main>
}
