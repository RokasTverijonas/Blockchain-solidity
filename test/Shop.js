import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";

const { ethers } = await network.create();

const PRICE = 10n ** 18n;
const DELIVERY_PERIOD = 3600n;
const CONFIRM_PERIOD = 3600n;

const State = { Created: 0n, Paid: 1n, Confirmed: 2n, Delivered: 3n, Completed: 4n, Cancelled: 5n, Refunded: 6n};

//helpers

async function expectRevert(promise, message) {
    await assert.rejects(promise, (err) => {
        assert.ok(
            err.message.includes(message),
            `Expected "${message}", got: ${err.message}`,
        );
        return true;
    });
}

async function send(txPromise) {
    const tx = await txPromise;
    return tx.wait();
}

function findEvent(contract, receipt, eventName) {
    for (const log of receipt.logs) {
        const parsed = contract.interface.parseLog(log);
        if (parsed && parsed.name === eventName) return parsed;
    }
    return null;
}

function feeOf(receipt) {
    return receipt.gasUsed * receipt.gasPrice;
}

async function contractBalance(shop) {
    return ethers.provider.getBalance(await shop.getAddress());
}

async function deploy() {
    const [seller, buyer, courier, stranger] = await ethers.getSigners();
    const shop = await ethers.deployContract("Shop", ["Knyga", PRICE, DELIVERY_PERIOD, CONFIRM_PERIOD]);
    return { shop, seller, buyer, courier, stranger };
}

async function deployPaid() {
    const ctx = await deploy();
    await send(ctx.shop.connect(ctx.buyer).buy({ value: PRICE }));
    return ctx;
}

async function deployConfirmed() {
    const ctx = await deployPaid();
    await send(ctx.shop.connect(ctx.seller).confirmOrder(ctx.courier.address));
    return ctx;
}

async function deployCompleted() {
    const ctx = await deployConfirmed();
    await send(ctx.shop.connect(ctx.courier).markDelivered());
    await send(ctx.shop.connect(ctx.buyer).confirmReceived());
    return ctx;
}

//tests


describe("Shop", () => {

    describe("Deployment", () => {
        it("sets seller, item, price and Created state", async () => {
            const { shop, seller } = await deploy();

            assert.equal(await shop.seller(), seller.address);
            assert.equal(await shop.itemName(), "Knyga");
            assert.equal(await shop.price(), PRICE);
            assert.equal(await shop.state(), State.Created);
        });

        it("rejects a zero price", async () => {
            await expectRevert(ethers.deployContract("Shop", ["Knyga", 0n, DELIVERY_PERIOD, CONFIRM_PERIOD]), "Price must be positive");
        });
    });

    describe("Happy path", () => {
        it("buy -> confirm -> deliver -> receive -> withdraw", async () => {
            const { shop, seller, buyer, courier } = await deploy();

            const buyReceipt = await send(shop.connect(buyer).buy({ value: PRICE }));
            const purchased = findEvent(shop, buyReceipt, "Purchased");
            assert.equal(purchased.args.buyer, buyer.address);
            assert.equal(purchased.args.amount, PRICE);

            assert.equal(await contractBalance(shop), PRICE);

            const confirmReceipt = await send(shop.connect(seller).confirmOrder(courier.address));
            assert.equal(findEvent(shop, confirmReceipt, "OrderConfirmed").args.courier, courier.address);

            const deliverReceipt = await send(shop.connect(courier).markDelivered());
            assert.ok(findEvent(shop, deliverReceipt, "Delivered"));

            const receivedReceipt = await send(shop.connect(buyer).confirmReceived());
            assert.ok(findEvent(shop, receivedReceipt, "Received"));
            assert.equal(await shop.state(), State.Completed);

            const sellerBefore = await ethers.provider.getBalance(seller.address);
            const withdrawReceipt = await send(shop.connect(seller).withdraw());
            const sellerAfter = await ethers.provider.getBalance(seller.address);

            assert.equal(sellerAfter - sellerBefore + feeOf(withdrawReceipt), PRICE);
            assert.ok(findEvent(shop, withdrawReceipt, "Withdrawn"));
            assert.equal(await contractBalance(shop), 0n);
            assert.equal(await shop.paidOut(), true);
        });
    });


    describe("Permissions", () => {
        it("seller cannot buy their own item", async () => {
            const { shop, seller } = await deploy();
            await expectRevert(shop.connect(seller).buy({ value: PRICE }), "Seller cannot buy");
        });

        it("only seller can confirm the order", async () => {
            const { shop, courier, stranger } = await deployPaid();
            await expectRevert(shop.connect(stranger).confirmOrder(courier.address), "Only seller");

            assert.equal(await shop.state(), State.Paid);
        });

        it("a stranger cannot mark delivery", async () => {

            const { shop, stranger } = await deployConfirmed();
            await expectRevert(shop.connect(stranger).markDelivered(), "Only courier");
            assert.equal(await shop.state(), State.Confirmed);
        });

        it("only buyer can confirm receipt", async () => {
            const { shop, courier } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered());
            await expectRevert(shop.connect(courier).confirmReceived(), "Only buyer");
        });

        it("only seller can withdraw", async () => {
            const { shop, buyer } = await deployCompleted();
            await expectRevert(shop.connect(buyer).withdraw(), "Only seller");
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("only buyer can cancel", async () => {

            const { shop, stranger } = await deployPaid();
            await expectRevert(shop.connect(stranger).cancel(), "Only buyer");
        });

    });

    describe("Invalid data", () => {
        it("rejects 0 ETH, 1 wei and too much", async () => {
            const { shop, buyer } = await deploy();
            for (const value of [0n, 1n, PRICE + 1n]) {
                await expectRevert(shop.connect(buyer).buy({ value }), "Wrong amount");
            }
            assert.equal(await shop.state(), State.Created);
            assert.equal(await contractBalance(shop), 0n);
        });

        it("rejects zero address, seller or buyer as courier", async () => {
            const { shop, seller, buyer } = await deployPaid();
            for (const addr of [ethers.ZeroAddress, seller.address, buyer.address]) {
                await expectRevert(shop.connect(seller).confirmOrder(addr), "Invalid courier");
            }
        });
    });

    describe("Order of actions and repeats", () => {
        it("cannot confirm before payment", async () => {
            const { shop, seller, courier } = await deploy();
            await expectRevert(shop.connect(seller).confirmOrder(courier.address), "Wrong state");
            assert.equal(await shop.state(), State.Created);
        });

        it("cannot buy twice", async () => {
            const { shop, stranger } = await deployPaid();
            await expectRevert(shop.connect(stranger).buy({ value: PRICE }), "Wrong state");
        });

        it("cannot withdraw before buyer confirms receipt", async () => {
            const { shop, seller, courier } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered());
            await expectRevert(shop.connect(seller).withdraw(), "Wrong state");
        });

        it("payment is not paid out twice", async () => {
            const { shop, seller } = await deployCompleted();
            await send(shop.connect(seller).withdraw());
            await expectRevert(shop.connect(seller).withdraw(), "Already paid out");
        });
    });

    describe("Cancellation", () => {
        it("buyer cancels before confirmation and gets refunded", async () => {
            const { shop, buyer } = await deployPaid();

            const before = await ethers.provider.getBalance(buyer.address);
            const receipt = await send(shop.connect(buyer).cancel());
            const after = await ethers.provider.getBalance(buyer.address);

            
            const cancelled = findEvent(shop, receipt, "OrderCancelled");
            assert.equal(cancelled.args.buyer, buyer.address);
            assert.equal(cancelled.args.refund, PRICE);
            
            assert.equal(after - before + feeOf(receipt), PRICE);
            assert.equal(await shop.state(), State.Cancelled);
            assert.equal(await contractBalance(shop), 0n);
        });

        it("cannot cancel after the seller confirmed", async () => {
            const { shop, buyer } = await deployConfirmed();
            await expectRevert(shop.connect(buyer).cancel(), "Wrong state");
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("cannot cancel twice", async () => {
            const { shop, buyer } = await deployPaid();
            await send(shop.connect(buyer).cancel());
            await expectRevert(shop.connect(buyer).cancel(), "Wrong state");
        });
    });
});





