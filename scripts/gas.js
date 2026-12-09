import { network } from "hardhat";

const PRICE = 10n ** 18n;
const PERIOD = 120n;

const { ethers } = await network.create();
const [seller, buyer, courier] = await ethers.getSigners();

const results = [];

async function measure(name, txPromise) {
    const tx = await txPromise;
    const receipt = await tx.wait();
    results.push({ funkcija: name, gas: Number(receipt.gasUsed) });
}

async function increaseTime(seconds) {
    await ethers.provider.send("evm_increaseTime", [Number(seconds)]);
    await ethers.provider.send("evm_mine", []);
}

// Diegimas
const factory = await ethers.getContractFactory("Shop");
const shop = await factory.deploy("Laikrodis", PRICE, PERIOD, PERIOD);
await measure("deploy", Promise.resolve(shop.deploymentTransaction()));

const asBuyer = shop.connect(buyer);
const asSeller = shop.connect(seller);
const asCourier = shop.connect(courier);

// Užsakymas #0: pagrindinė eiga
await measure("buy", asBuyer.buy({ value: PRICE }));
await measure("confirmOrder", asSeller.confirmOrder(0, courier.address));
await measure("markDelivered", asCourier.markDelivered(0));
await measure("confirmReceived", asBuyer.confirmReceived(0));
await measure("withdraw", asSeller.withdraw(0));

// Užsakymas #1: atšaukimas
await asBuyer.buy({ value: PRICE });
await measure("cancel", asBuyer.cancel(1));

// Užsakymas #2: grąžinimas po pristatymo termino
await asBuyer.buy({ value: PRICE });
await asSeller.confirmOrder(2, courier.address);
await increaseTime(PERIOD + 1n);
await measure("refundAfterDeadline", asBuyer.refundAfterDeadline(2));

// Užsakymas #3: užbaigimas po gavimo termino
await asBuyer.buy({ value: PRICE });
await asSeller.confirmOrder(3, courier.address);
await asCourier.markDelivered(3);
await increaseTime(PERIOD + 1n);
await measure("completeAfterTimeout", asSeller.completeAfterTimeout(3));

console.table(results);