import hardhatNodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";
import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import hardhatIgnitionEthers from "@nomicfoundation/hardhat-ignition-ethers";
import { defineConfig } from "hardhat/config";

export default defineConfig({
   plugins: [hardhatNodeTestRunner, hardhatEthers, hardhatIgnitionEthers],
  solidity: {
    version: "0.8.39",
  },
});
