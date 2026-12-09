import fs from "node:fs/promises";
import { network } from "hardhat";

const ITEM_NAME = "Laikrodis";
const PRICE = 10n ** 18n;

const DELIVERY_PERIOD = 120n;
const CONFIRM_PERIOD = 120n;

const { ethers } = await network.getOrCreate();

const { chainId } = await ethers.provider.getNetwork();
if (chainId !== 31337n) {
    throw new Error(`Expected local chain 31337, got ${chainId}`);
}

const [seller, buyer, courier] = await ethers.getSigners();

const shop = await ethers.deployContract("Shop", [ITEM_NAME, PRICE, DELIVERY_PERIOD, CONFIRM_PERIOD]);
await shop.waitForDeployment();
const address = await shop.getAddress();

const artifact = await fs.readFile("artifacts/contracts/Shop.sol/Shop.json", "utf8");
const deployment = {
    chainId: 31337,
    rpcUrl: "http://127.0.0.1:8545",
    address,
    abi: JSON.parse(artifact).abi,
};

await fs.mkdir("public", { recursive: true });
await fs.writeFile("public/deployment.json", JSON.stringify(deployment, null, 2));

console.log(`Shop deployed to ${address}`);
console.log(`Item: ${ITEM_NAME}, price: ${ethers.formatEther(PRICE)} ETH`);
console.log(`Seller  (Account #0): ${seller.address}`);
console.log(`Buyer   (Account #1): ${buyer.address}`);
console.log(`Courier (Account #2): ${courier.address}`);
console.log("Saved address and ABI to public/deployment.json");