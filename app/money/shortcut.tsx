import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { useColors } from '@/components/theme';
import { Card, CardSection, Screen, T } from '@/components/ui';

const SMS_URL = 'kaizen://money/add?auto=1&sms=';
const QUICK_URL = 'kaizen://money/add?amount=';

function Step({ n, children }: { n: number; children: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: `${c.accent}26`, alignItems: 'center', justifyContent: 'center' }}>
        <T v="small" color={c.accent} style={{ fontWeight: '800' }}>{String(n)}</T>
      </View>
      <T style={{ flex: 1 }}>{children}</T>
    </View>
  );
}

function Code({ text }: { text: string }) {
  const c = useColors();
  return <Text selectable style={{ fontFamily: 'Menlo', fontSize: 13, color: c.accent, backgroundColor: c.surface2, padding: 10, borderRadius: 10 }}>{text}</Text>;
}

/** How to auto-log bank SMS with an iPhone Shortcuts automation (iPhone apps can't read SMS themselves). */
export default function ShortcutSetup() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Auto-log from bank SMS' }} />
      <T v="muted">iPhone doesn’t let apps read your messages, but the Shortcuts app can pass each bank SMS to Kaizen. One-time setup, about 3 minutes.</T>
      <CardSection title="Bank SMS → Kaizen" icon="flash-outline">
        <Step n={1}>Open Shortcuts → Automation → + → Message.</Step>
        <Step n={2}>Message Contains: “debited” (make a second automation later for “credited” and one for “spent” if your card SMS uses it). Optionally set Sender to your bank, e.g. HDFCBK.</Step>
        <Step n={3}>Choose “Run Immediately” and turn off “Notify When Run”. Tap Next → New Blank Automation.</Step>
        <Step n={4}>Add action “URL Encode”, with input: Shortcut Input → Content (the message text).</Step>
        <Step n={5}>Add action “Text” and type the line below, then insert the “URL Encoded Text” variable at the end:</Step>
        <Code text={`${SMS_URL}[URL Encoded Text]`} />
        <Step n={6}>Add action “Open URLs” with that Text. Done.</Step>
      </CardSection>
      <Card style={{ gap: 6 }}>
        <T v="h3">What happens</T>
        <T v="small">When a bank SMS arrives, Kaizen opens, reads the amount and merchant, saves it to the right category (it remembers what you picked for that merchant before) and shows Undo / Edit. OTPs, payment requests and due-date reminders are ignored.</T>
        <T v="small">Put the last 4 digits of your account in the account’s name (e.g. “HDFC 1234”) so the SMS lands in the right account.</T>
      </Card>
      <CardSection title="Bonus: Back Tap quick add" icon="hand-left-outline">
        <T v="small">Shortcut with “Ask for Number” → Text below + the number → “Open URLs”. Then Settings → Accessibility → Touch → Back Tap → Double Tap → your shortcut.</T>
        <Code text={`${QUICK_URL}[Provided Input]`} />
      </CardSection>
    </Screen>
  );
}
