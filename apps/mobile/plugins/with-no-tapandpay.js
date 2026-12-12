// @stripe/stripe-react-native declares compileOnly
// com.stripe:stripe-android-issuing-push-provisioning, which pulls
// com.google.android.gms:play-services-tapandpay. Google does not publish
// that artifact on any public Maven repo, so Gradle fails to resolve it.
// The Stripe module calls push provisioning by reflection, so dropping the
// transitive dependency only disables Issuing "Add to Google Wallet"
// (not used by StageBuddy).
const { withProjectBuildGradle } = require("expo/config-plugins");

const MARKER = "// with-no-tapandpay";
const SNIPPET = `
${MARKER}
allprojects {
  configurations.all {
    exclude group: "com.google.android.gms", module: "play-services-tapandpay"
  }
}
`;

module.exports = function withNoTapAndPay(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += SNIPPET;
    }
    return cfg;
  });
};
