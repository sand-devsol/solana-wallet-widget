# Solana Wallet Widget for iPhone

A free widget that shows how much your Solana wallet is up or down, coin by coin. It runs in [Scriptable](https://apps.apple.com/app/scriptable/id1405459188), a free app. It needs no server, sign-up or API key.

![Widget preview in three sizes](preview.png)

*Simulated preview with an invented wallet. The font looks slightly different on the device.*

> **Use your public address only.** This widget never asks for your seed phrase or private key. Anyone who does is trying to rob you.

## What it shows

- Total gain or loss, in money and percent: since purchase or over the last 24 hours.
- Total wallet value. You can add up to 5 wallets together in one widget.
- Each coin with its amount, price, value and gain or loss.
- The full coin list: tap **+N more** in the medium or large widget, or run the script and choose **Coin list**. Tap a coin to see its chart on DexScreener.
- Small, medium and large sizes, extra large on iPad, and the Lock Screen.
- Light and dark mode.

## Install

You need an iPhone or iPad with iOS 17 or later.

1. Install [Scriptable](https://apps.apple.com/app/scriptable/id1405459188) from the App Store.
2. Open [SolanaWallet.js](SolanaWallet.js) in this repository and copy all of it.
3. In Scriptable, tap **+**, paste the code and name it `Solana Wallet`.
4. Run the script with ▶ and paste your wallet's **public address**.
5. On the Home Screen, touch and hold an empty area, add a **Scriptable** widget and pick a size.
6. Touch and hold the widget, tap **Edit Widget** and choose `Solana Wallet` under **Script**.

For the Lock Screen, add the Scriptable widget while customizing it and choose the same script.

## Settings

Running the script inside Scriptable opens a menu where you can see the full coin list, add or change wallets, choose the period, order and currency, and preview each size.

To have several different widgets, use **Edit Widget → Parameter** to write what changes in each one, separated by commas and in any order:

| Option | Values | Example |
| --- | --- | --- |
| Wallet | public address, or up to 5 to add them together | `ADDRESS_1, ADDRESS_2` |
| Period | `buy` or `24h` | `24h` |
| Currency | 3-letter code | `EUR` |
| Order | `value` (largest first) or `movers` (biggest rises and falls first) | `movers` |

Full example: `YOUR_ADDRESS, 24h, EUR, movers`

With `movers`, coins worth less than $1 go after the rest, so that leftovers do not fill the widget.

If there is no exchange rate for a currency, amounts are shown in US dollars.

## How it is calculated

- **Last 24 h:** compares the current value of what you hold with what that same amount was worth 24 hours ago.
- **Since purchase:** compares the current price with your average purchase price. It only counts what you bought through swaps on Solana.
- **Several wallets:** amounts are added together, and the average purchase price takes into account how much you bought in each one.
- Coins you received by transfer, for example from an exchange, have no known purchase price and are left out of the gain. If a coin has no purchases at all, you will see "no purchase".
- The gain covers coins you still hold. It does not include sales you already closed.
- For other currencies, today's exchange rate is applied to the US dollar amounts.

## Limits

- **It is not real time.** The widget asks for new data every 15 minutes, but iOS decides when it actually refreshes. The time shown is the time of the data.
- **Purchase prices may stop working.** They come from an undocumented Jupiter service. If it fails, the widget shows the last 24 hours instead.
- **Very cheap coins are shown**, even if one unit costs $0.00000001 or everything you hold of it is worth less than a cent. They are sorted by value, so the smallest ones may be grouped in the "+N more" line: tap it to see them all.
- Coins with no reliable market price, usually because nobody trades them anymore, appear as "no price" if you bought them, and do not count in the totals. If you only received them, they are hidden, because most are spam.
- NFTs and staked or DeFi funds are not shown. In wallets with more than 200 different coins, only 200 are checked, starting with SOL and the ones you bought.
- Prices are requested for 200 different coins at most.
- It only works on iPhone and iPad. Scriptable is not available for Android.

## Privacy

Your settings and the latest data are stored only on your device. There are no analytics and no server of ours. The widget contacts these services directly:

| Service | What it receives | What for |
| --- | --- | --- |
| Jupiter (`jup.ag`) | public address and coins | balances, prices and average purchase price |
| Solana (`api.mainnet-beta.solana.com`) | public address | balances, if Jupiter fails |
| DexScreener | coins, without your address | symbols |
| Frankfurter | currency code | exchange rates |

As with any connection, these services also see your IP address. Tapping a coin in the medium and large sizes opens its DexScreener page.

## Troubleshooting

| You see | What to do |
| --- | --- |
| "Add your wallet" | Run the script in Scriptable and paste your public address. |
| "Invalid address" | Check the widget's parameter: one of the words is not recognized. |
| "No connection" | Wait for the next refresh, or run the script to test it. |
| ⚠︎ next to the time | The last request failed and you are seeing earlier data. |
| "No coins with a price" | The wallet is empty, or its coins have no reliable price. |

## Contributing

Bug reports and improvements are welcome through issues and pull requests. Do not post your address if you do not want it linked to you.

## License and disclaimer

[MIT](LICENSE). Data may be wrong or delayed. It is not financial advice and is not suitable for tax reporting. This is an independent project, not affiliated with Solana, Jupiter, DexScreener, Frankfurter or Scriptable.
