import { CheckCircle, LinkSimple, Wallet } from "@phosphor-icons/react/dist/ssr";
import { LogoMark } from "./site";

export default function HeroPanel() {
  return (
    <div
      className="hero-product"
      role="img"
      aria-label="Anyway product screen showing 40 USDC sent to Ada and waiting behind a claim link"
    >
      <div className="send-card product-card" aria-hidden="true">
        <div className="product-head">
          <span className="product-brand"><LogoMark /> Send money</span>
          <span className="product-wallet"><Wallet size={16} weight="duotone" /> G…7K4P</span>
        </div>

        <div className="product-amount">
          <span>You send</span>
          <div><b className="num">40.00</b><em>USDC</em></div>
        </div>

        <div className="product-receiver">
          <span className="product-avatar">A</span>
          <span><b>Ada</b><small>ada@example.com</small></span>
          <span className="badge b-waiting">Waiting</span>
        </div>

        <div className="product-steps">
          <span className="done"><i><CheckCircle size={17} weight="fill" /></i>Checked</span>
          <span className="done"><i><CheckCircle size={17} weight="fill" /></i>Sent</span>
          <span><i><LinkSimple size={16} weight="bold" /></i>Claim</span>
        </div>

        <div className="send-rows product-rows">
          <div><span>They get</span><b className="num">40.00 USDC</b></div>
          <div><span>Claim link expires</span><b>In 7 days</b></div>
          <div><span>If unclaimed</span><b>Returns to you</b></div>
        </div>

        <span className="btn send-btn product-button">Send anyway</span>
      </div>

      <div className="claim-toast" aria-hidden="true">
        <CheckCircle size={24} weight="fill" />
        <span><b>Claim link sent</b><small>Ada can claim when she is ready</small></span>
      </div>
    </div>
  );
}
